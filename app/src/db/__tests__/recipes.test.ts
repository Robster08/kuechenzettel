/** Rezepte, Wochenplan und Haushaltsprofil auf einer echten SQLite-Datenbank. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { emptyDraft, type RecipeDraft } from '@/domain/recipes';
import {
  HH,
  actor,
  clearDb,
  givenItem,
  listId,
  outboxEntries,
  outboxVersusDb,
  rowOf,
  rowsOf,
  setUpDb,
} from '@/testing/localDb';

import {
  addPlanEntry,
  movePlanEntry,
  removePlanEntry,
  restorePlanEntries,
  setPlanServings,
} from '../mealPlan';
import { updateHouseholdProfile } from '../profile';
import {
  addIngredientsToList,
  addPlanIngredientsToList,
  deleteRecipe,
  loadRecipeDraft,
  saveRecipe,
} from '../recipes';
import {
  householdProfile,
  item,
  mealPlanEntry,
  recipe,
  recipeIngredient,
  recipeStep,
  shoppingItem,
} from '../schema';
import { addItemToList, checkOff } from '../shopping';

jest.mock('expo-sqlite', () => jest.requireActual('@/testing/expoSqlite'));
jest.mock('expo-crypto', () => jest.requireActual('node:crypto'));

const NOW = new Date(2026, 11, 10, 10, 0);

beforeAll(setUpDb);
beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  clearDb();
});
afterEach(() => {
  const { fromOutbox, local } = outboxVersusDb();
  expect(fromOutbox).toEqual(local);
  jest.useRealTimers();
});

const ingredient = (name: string, quantity = '', itemId: string | null = null) => ({
  key: name,
  id: null,
  itemId,
  name,
  quantity,
  optional: false,
});

const lasagne = (): RecipeDraft => ({
  ...emptyDraft(),
  title: 'Lasagne',
  servings: '2',
  duration: '60',
  categories: ['pasta'],
  ingredients: [ingredient('Hackfleisch', '500 g'), ingredient('Tomaten', '3')],
  steps: [
    { key: 'a', id: null, text: 'Anbraten' },
    { key: 'b', id: null, text: 'Backen' },
  ],
});

const active = <T extends { deletedAt: string | null }>(rows: T[]) =>
  rows.filter((r) => r.deletedAt === null);
const ingredientIds = (recipeId: string) =>
  loadRecipeDraft(recipeId)!.ingredients.map((i) => i.id!);

describe('Rezept speichern', () => {
  it('lädt genau das, was gespeichert wurde', () => {
    const id = saveRecipe(HH, null, lasagne());
    expect(loadRecipeDraft(id)).toMatchObject({
      title: 'Lasagne',
      servings: '2',
      duration: '60',
      categories: ['pasta'],
      ingredients: [
        { name: 'Hackfleisch', quantity: '500 g', optional: false },
        { name: 'Tomaten', quantity: '3', optional: false },
      ],
      steps: [{ text: 'Anbraten' }, { text: 'Backen' }],
    });
    expect(rowsOf(item)).toHaveLength(2);
    expect(loadRecipeDraft('gibt-es-nicht')).toBeNull();
  });

  it('schreibt ohne Änderung nichts in die Outbox', () => {
    const id = saveRecipe(HH, null, lasagne());
    const before = outboxEntries().length;
    saveRecipe(HH, id, loadRecipeDraft(id)!);
    expect(outboxEntries()).toHaveLength(before);
  });

  it('schickt nur die geänderten Felder', () => {
    const id = saveRecipe(HH, null, lasagne());
    const before = outboxEntries().length;
    saveRecipe(HH, id, { ...loadRecipeDraft(id)!, title: 'Lasagne al forno' });
    expect(outboxEntries().slice(before)).toMatchObject([
      { tableName: 'recipe', fields: { id, title: 'Lasagne al forno' } },
    ]);
  });

  it('gleicht Zutaten und Schritte ab und löscht dabei nur weich', () => {
    const id = saveRecipe(HH, null, lasagne());
    const draft = loadRecipeDraft(id)!;
    saveRecipe(HH, id, {
      ...draft,
      ingredients: [{ ...draft.ingredients[1], quantity: '4' }, ingredient('Käse')],
      steps: [draft.steps[1], { key: 'c', id: null, text: 'Servieren' }],
    });
    const after = loadRecipeDraft(id)!;
    expect(after.ingredients.map((i) => [i.name, i.quantity])).toEqual([
      ['Tomaten', '4'],
      ['Käse', ''],
    ]);
    expect(after.steps.map((s) => s.text)).toEqual(['Backen', 'Servieren']);
    expect(rowsOf(recipeIngredient)).toHaveLength(3);
    expect(rowsOf(recipeStep)).toHaveLength(3);
  });

  it('löscht ein Rezept samt Zutaten und Schritten, andere bleiben', () => {
    const id = saveRecipe(HH, null, lasagne());
    const other = saveRecipe(HH, null, { ...lasagne(), title: 'Auflauf' });
    deleteRecipe(id);
    expect(active(rowsOf(recipe)).map((r) => r.id)).toEqual([other]);
    expect(active(rowsOf(recipeIngredient)).every((r) => r.recipeId === other)).toBe(true);
    expect(active(rowsOf(recipeStep))).toHaveLength(2);
    expect(rowsOf(recipeStep)).toHaveLength(4);
  });
});

describe('Zutaten auf die Liste', () => {
  it('setzt nur die gewählten darauf, Menge auf die Portionen umgerechnet', () => {
    const id = saveRecipe(HH, null, lasagne());
    const [meat] = ingredientIds(id);
    expect(addIngredientsToList(actor, id, [meat], 2)).toBe(1);
    expect(rowsOf(shoppingItem)).toMatchObject([
      { state: 'open', note: '1000 g · Lasagne', source: 'recipe', recipeId: id },
    ]);
    expect(addIngredientsToList(actor, id, [])).toBe(0);
    expect(addIngredientsToList(actor, 'gibt-es-nicht', [meat])).toBe(0);
  });

  it('ergänzt von Hand Eingetragenes und lässt dessen Quelle stehen', () => {
    const meat = givenItem('Hackfleisch');
    addItemToList(actor, meat, '1 kg');
    const id = saveRecipe(HH, null, lasagne());
    addIngredientsToList(actor, id, ingredientIds(id));
    expect(rowOf(shoppingItem, listId(meat))).toMatchObject({
      note: '1 kg; 500 g · Lasagne',
      source: 'manual',
      recipeId: null,
    });
    const patch = outboxEntries().findLast((e) => e.rowId === listId(meat))!;
    expect(patch.fields).toEqual({ id: listId(meat), note_append: '500 g · Lasagne' });
  });

  it('öffnet Erledigtes neu, ohne Reste vom letzten Mal', () => {
    const meat = givenItem('Hackfleisch');
    addItemToList(actor, meat, '1 kg');
    checkOff(actor, listId(meat));
    const id = saveRecipe(HH, null, lasagne());
    addIngredientsToList(actor, id, ingredientIds(id));
    expect(rowOf(shoppingItem, listId(meat))).toMatchObject({
      state: 'open',
      note: '500 g · Lasagne',
      source: 'recipe',
      recipeId: id,
      doneAt: null,
      doneBy: null,
    });
  });

  it('zählt einen Artikel aus zwei Rezepten einmal und behält beide Mengen', () => {
    const a = saveRecipe(HH, null, lasagne());
    const b = saveRecipe(HH, null, {
      ...lasagne(),
      title: 'Chili',
      ingredients: [ingredient('Hackfleisch', '300 g')],
    });
    const batches = [a, b].map((recipeId) => ({
      recipeId,
      factor: 1,
      ingredientIds: ingredientIds(recipeId),
    }));
    expect(addPlanIngredientsToList(actor, batches)).toBe(2);
    expect(rowsOf(shoppingItem).map((s) => s.note)).toContain('500 g · Lasagne; 300 g · Chili');
  });
});

describe('Wochenplan', () => {
  it('trägt ein, verschiebt und ändert Portionen', () => {
    const recipeId = saveRecipe(HH, null, lasagne());
    const id = addPlanEntry(actor, '2026-12-14', 'dinner', { recipeId });
    movePlanEntry(id, '2026-12-15', 'lunch');
    setPlanServings(id, 4);
    expect(rowOf(mealPlanEntry, id)).toMatchObject({
      date: '2026-12-15',
      meal: 'lunch',
      recipeId,
      freeText: null,
      servings: 4,
    });
  });

  it('entfernt die Reste mit und stellt genau das Entfernte wieder her', () => {
    const id = addPlanEntry(actor, '2026-12-14', 'dinner', { freeText: 'Suppe' });
    const rest = (date: string) => addPlanEntry(actor, date, 'lunch', { freeText: 'Suppe' }, id);
    const gone = rest('2026-12-15');
    const kept = rest('2026-12-16');
    const other = addPlanEntry(actor, '2026-12-16', 'dinner', { freeText: 'Pizza' });
    removePlanEntry(gone);

    const removed = removePlanEntry(id);
    expect(new Set(removed)).toEqual(new Set([id, kept]));
    expect(active(rowsOf(mealPlanEntry)).map((e) => e.id)).toEqual([other]);
    restorePlanEntries(removed);
    expect(rowOf(mealPlanEntry, kept)?.deletedAt).toBeNull();
    expect(rowOf(mealPlanEntry, gone)?.deletedAt).not.toBeNull();
  });
});

describe('Haushaltsprofil', () => {
  it('legt eine Zeile an und schickt nur die gemachten Angaben', () => {
    updateHouseholdProfile(actor, { diet: 'vegetarian' });
    expect(Object.keys(outboxEntries()[0].fields)).not.toContain('dislikes');
    updateHouseholdProfile(actor, { leftoversWanted: true });
    expect(outboxEntries()[1].fields).toEqual({ id: HH, leftovers_wanted: true });
    expect(rowsOf(householdProfile)).toMatchObject([
      { id: HH, diet: 'vegetarian', leftoversWanted: true, dislikes: null },
    ]);
  });
});
