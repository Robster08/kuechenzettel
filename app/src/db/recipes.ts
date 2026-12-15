/**
 * Rezepte auf der lokalen Datenbank: Lesen (reaktiv) und Schreiben (Transaktion + Outbox).
 * Die Regeln stehen als reine Funktionen in src/domain/recipes.ts.
 */
import { and, asc, eq, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo } from 'react';

import { newId } from '@/domain/ids';
import {
  changedFields,
  diffRows,
  filledIngredients,
  filledSteps,
  recipeFields,
  summarizeRecipes,
  type RecipeDraft,
} from '@/domain/recipes';

import { db, type Transaction } from './client';
import { useLiveRows } from './live';
import { insertWithOutbox, updateWithOutbox } from './outbox';
import { item, pantryItem, recipe, recipeIngredient, recipeStep } from './schema';
import { findOrCreateItem } from './shopping';

// ---------------------------------------------------------------------------
// Lesen
// ---------------------------------------------------------------------------

/** Vorratsstatus einer Zutat: null = nicht im Vorrat (oder Artikel wird nicht geführt). */
const pantryJoin = and(
  eq(pantryItem.itemId, recipeIngredient.itemId),
  eq(pantryItem.householdId, recipeIngredient.householdId),
  isNull(pantryItem.deletedAt),
);

/**
 * Alle Rezepte des Haushalts für die Übersicht, alphabetisch – mit Zahl und Namen der Zutaten
 * (Suche) und Zahl der fehlenden Zutaten laut Vorrat („Alles da“ / „3 fehlen“, domain
 * `summarizeRecipes`). Aktualisiert sich auch, wenn sich nur der Vorrat ändert.
 */
export function useRecipes(householdId: string) {
  const { data: recipes } = useLiveQuery(
    db
      .select({
        id: recipe.id,
        title: recipe.title,
        servings: recipe.servings,
        durationMinutes: recipe.durationMinutes,
      })
      .from(recipe)
      .where(and(eq(recipe.householdId, householdId), isNull(recipe.deletedAt)))
      .orderBy(asc(recipe.title)),
    [householdId],
  );
  const rows = useLiveRows(
    db
      .select({
        recipeId: recipeIngredient.recipeId,
        name: item.name,
        optional: recipeIngredient.optional,
        trackInPantry: item.trackInPantry,
        pantryStatus: pantryItem.status,
      })
      .from(recipeIngredient)
      .innerJoin(item, eq(item.id, recipeIngredient.itemId))
      .leftJoin(pantryItem, pantryJoin)
      .where(and(eq(recipeIngredient.householdId, householdId), isNull(recipeIngredient.deletedAt)))
      .orderBy(asc(recipeIngredient.sortOrder)),
    [recipeIngredient, item, pantryItem],
    householdId,
  );
  return useMemo(() => summarizeRecipes(recipes, rows), [recipes, rows]);
}

function recipeQuery(recipeId: string) {
  return db
    .select({
      id: recipe.id,
      title: recipe.title,
      servings: recipe.servings,
      durationMinutes: recipe.durationMinutes,
      notes: recipe.notes,
    })
    .from(recipe)
    .where(and(eq(recipe.id, recipeId), isNull(recipe.deletedAt)));
}

function ingredientsQuery(recipeId: string) {
  return db
    .select({
      id: recipeIngredient.id,
      itemId: recipeIngredient.itemId,
      name: item.name,
      quantity: recipeIngredient.quantity,
      optional: recipeIngredient.optional,
      sortOrder: recipeIngredient.sortOrder,
      trackInPantry: item.trackInPantry,
      pantryStatus: pantryItem.status,
    })
    .from(recipeIngredient)
    .innerJoin(item, eq(item.id, recipeIngredient.itemId))
    .leftJoin(pantryItem, pantryJoin)
    .where(and(eq(recipeIngredient.recipeId, recipeId), isNull(recipeIngredient.deletedAt)))
    .orderBy(asc(recipeIngredient.sortOrder), asc(item.name));
}

function stepsQuery(recipeId: string) {
  return db
    .select({ id: recipeStep.id, text: recipeStep.text, sortOrder: recipeStep.sortOrder })
    .from(recipeStep)
    .where(and(eq(recipeStep.recipeId, recipeId), isNull(recipeStep.deletedAt)))
    .orderBy(asc(recipeStep.sortOrder), asc(recipeStep.createdAt));
}

/**
 * Ein Rezept mit Zutaten (samt Vorratsstatus) und Schritten, live – ändert sich mit, wenn das
 * andere Gerät speichert oder sich der Vorrat ändert.
 */
export function useRecipe(recipeId: string) {
  const head = useLiveQuery(recipeQuery(recipeId), [recipeId]);
  const ingredients = useLiveRows(
    ingredientsQuery(recipeId),
    [recipeIngredient, item, pantryItem],
    recipeId,
  );
  const steps = useLiveQuery(stepsQuery(recipeId), [recipeId]);
  return {
    recipe: head.data[0] ?? null,
    // Noch nicht geladen ist etwas anderes als „gelöscht“ (dann zurück zur Übersicht).
    loaded: head.updatedAt !== undefined,
    ingredients,
    steps: steps.data,
  };
}

/** Lädt ein Rezept einmalig als Formular-Entwurf (zum Bearbeiten). null = nicht gefunden. */
export function loadRecipeDraft(recipeId: string): RecipeDraft | null {
  const [head] = recipeQuery(recipeId).all();
  if (!head) return null;
  return {
    title: head.title,
    servings: head.servings === null ? '' : String(head.servings),
    duration: head.durationMinutes === null ? '' : String(head.durationMinutes),
    notes: head.notes ?? '',
    ingredients: ingredientsQuery(recipeId)
      .all()
      .map((i) => ({
        key: i.id,
        id: i.id,
        itemId: i.itemId,
        name: i.name,
        quantity: i.quantity ?? '',
        optional: i.optional,
      })),
    steps: stepsQuery(recipeId)
      .all()
      .map((s) => ({ key: s.id, id: s.id, text: s.text })),
  };
}

// ---------------------------------------------------------------------------
// Schreiben
// ---------------------------------------------------------------------------

/**
 * Speichert das Formular in einer Transaktion: Rezept anlegen oder geänderte Felder patchen,
 * dann Zutaten und Schritte abgleichen (nur Änderungen, siehe domain `diffRows`). Unbekannte
 * Zutaten werden wie in der Liste als Artikel angelegt. Der Entwurf muss geprüft sein
 * (`checkRecipe`). Gibt die Id des Rezepts zurück.
 */
export function saveRecipe(
  householdId: string,
  recipeId: string | null,
  draft: RecipeDraft,
): string {
  return db.transaction((tx) => {
    const now = new Date().toISOString();
    const fields = recipeFields(draft);
    let id = recipeId;

    if (id === null) {
      id = newId();
      insertWithOutbox(
        tx,
        recipe,
        [{ id, householdId, ...fields, tags: [], createdAt: now, updatedAt: now }],
        now,
      );
    } else {
      const [before] = tx
        .select({
          title: recipe.title,
          servings: recipe.servings,
          durationMinutes: recipe.durationMinutes,
          notes: recipe.notes,
        })
        .from(recipe)
        .where(eq(recipe.id, id))
        .all();
      const changes = before ? changedFields(before, fields) : fields;
      if (Object.keys(changes).length > 0) updateWithOutbox(tx, recipe, id, changes, now);
    }

    saveIngredients(tx, householdId, id, draft, now);
    saveSteps(tx, householdId, id, draft, now);
    return id;
  });
}

function saveIngredients(
  tx: Transaction,
  householdId: string,
  recipeId: string,
  draft: RecipeDraft,
  now: string,
) {
  const existing = tx
    .select({
      id: recipeIngredient.id,
      itemId: recipeIngredient.itemId,
      quantity: recipeIngredient.quantity,
      optional: recipeIngredient.optional,
      sortOrder: recipeIngredient.sortOrder,
    })
    .from(recipeIngredient)
    .where(and(eq(recipeIngredient.recipeId, recipeId), isNull(recipeIngredient.deletedAt)))
    .all();

  const wanted = filledIngredients(draft).map((i) => {
    const quantity = i.quantity.trim();
    return {
      id: i.id,
      itemId: i.itemId ?? findOrCreateItem(tx, householdId, i.name).itemId,
      quantity: quantity === '' ? null : quantity,
      optional: i.optional,
    };
  });

  const changes = diffRows<{ itemId: string; quantity: string | null; optional: boolean }>(
    existing,
    wanted,
  );
  if (changes.insert.length > 0) {
    insertWithOutbox(
      tx,
      recipeIngredient,
      changes.insert.map((row) => ({
        id: newId(),
        householdId,
        recipeId,
        ...row,
        createdAt: now,
        updatedAt: now,
      })),
      now,
    );
  }
  for (const row of changes.update) {
    updateWithOutbox(tx, recipeIngredient, row.id, row.changes, now);
  }
  for (const rowId of changes.remove) {
    updateWithOutbox(tx, recipeIngredient, rowId, { deletedAt: now }, now);
  }
}

function saveSteps(
  tx: Transaction,
  householdId: string,
  recipeId: string,
  draft: RecipeDraft,
  now: string,
) {
  const existing = tx
    .select({ id: recipeStep.id, text: recipeStep.text, sortOrder: recipeStep.sortOrder })
    .from(recipeStep)
    .where(and(eq(recipeStep.recipeId, recipeId), isNull(recipeStep.deletedAt)))
    .all();
  const wanted = filledSteps(draft).map((s) => ({ id: s.id, text: s.text.trim() }));

  const changes = diffRows<{ text: string }>(existing, wanted);
  if (changes.insert.length > 0) {
    insertWithOutbox(
      tx,
      recipeStep,
      changes.insert.map((row) => ({
        id: newId(),
        householdId,
        recipeId,
        ...row,
        createdAt: now,
        updatedAt: now,
      })),
      now,
    );
  }
  for (const row of changes.update) {
    updateWithOutbox(tx, recipeStep, row.id, row.changes, now);
  }
  for (const rowId of changes.remove) {
    updateWithOutbox(tx, recipeStep, rowId, { deletedAt: now }, now);
  }
}

/** Löscht ein Rezept samt Zutaten und Schritten (`deleted_at`, eine Transaktion). */
export function deleteRecipe(recipeId: string): void {
  db.transaction((tx) => {
    const now = new Date().toISOString();
    updateWithOutbox(tx, recipe, recipeId, { deletedAt: now }, now);
    for (const table of [recipeIngredient, recipeStep]) {
      const rows = tx
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.recipeId, recipeId), isNull(table.deletedAt)))
        .all();
      for (const row of rows) updateWithOutbox(tx, table, row.id, { deletedAt: now }, now);
    }
  });
}
