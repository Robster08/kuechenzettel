/** Einkaufsliste auf einer echten SQLite-Datenbank: Transaktionen, Outbox und Rückgängig. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { markSeedPending } from '@/lib/seedPending';
import {
  HH,
  actor,
  clearDb,
  givenGroup,
  givenItem,
  listId,
  outboxEntries,
  outboxVersusDb,
  rowOf,
  rowsOf,
  setUpDb,
  stockId,
} from '@/testing/localDb';

import {
  category,
  item,
  outbox,
  pantryItem,
  purchase,
  shoppingItem,
  storageLocation,
} from '../schema';
import { db } from '../client';
import { setPantryBestBefore } from '../pantry';
import { seedHousehold, seedIfPending } from '../seed';
import {
  addImportedToList,
  addItemToList,
  addTextToList,
  checkOff,
  getItemContext,
  getQuantityContext,
  removeFromList,
  restoreToList,
  saveCategoryOrder,
  setItemCategory,
  setShoppingNote,
  tapRecentlyBought,
  undoCheckOff,
  undoImport,
} from '../shopping';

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

describe('Hinzufügen', () => {
  it('legt einen unbekannten Artikel samt Listeneintrag an', () => {
    const result = addTextToList(actor, 'Milch 2 l')!;
    expect(result).toMatchObject({ kind: 'create', itemName: 'Milch', createdItem: true });
    expect(rowOf(item, result.itemId)).toMatchObject({ name: 'Milch', nameNormalized: 'milch' });
    expect(rowOf(shoppingItem, listId(result.itemId))).toMatchObject({
      state: 'open',
      note: '2 l',
      source: 'manual',
      addedBy: 'person-1',
    });
    // Reihenfolge zählt: Der Server braucht den Artikel vor dem Listeneintrag.
    expect(outboxEntries().map((e) => e.tableName)).toEqual(['item', 'shopping_item']);
  });

  it('nutzt den vorhandenen Artikel und legt keinen zweiten Eintrag an', () => {
    const milk = givenItem('Milch');
    addTextToList(actor, 'milch 1 l');
    const again = addTextToList(actor, 'Milch 2 l')!;
    expect(again).toMatchObject({ kind: 'alreadyOpen', itemId: milk, noteChanged: true });
    expect(rowsOf(item)).toHaveLength(1);
    expect(rowsOf(shoppingItem)).toHaveLength(1);
    expect(rowOf(shoppingItem, listId(milk))?.note).toBe('1 l; 2 l');
  });

  it('schreibt nichts, wenn der Artikel schon genau so draufsteht', () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, '1 l');
    const before = outboxEntries().length;
    expect(addItemToList(actor, milk, '1 l').noteChanged).toBe(false);
    expect(outboxEntries()).toHaveLength(before);
  });

  it('nimmt keinen Artikel eines anderen Haushalts', () => {
    const foreign = givenItem('Milch', { householdId: 'anderer-haushalt' });
    expect(addTextToList(actor, 'Milch')!.itemId).not.toBe(foreign);
  });

  it('legt ohne Namen nichts an', () => {
    expect(addTextToList(actor, '   ')).toBeNull();
    expect(rowsOf(item)).toEqual([]);
  });
});

describe('Abhaken und Rückgängig', () => {
  it('erledigt den Eintrag, protokolliert den Kauf und füllt den Vorrat', () => {
    const shelf = givenGroup(storageLocation, 'Kühlschrank');
    const cucumber = givenItem('Gurke', { defaultLocationId: shelf });
    addItemToList(actor, cucumber, null);
    const undo = checkOff(actor, listId(cucumber))!;

    expect(rowOf(shoppingItem, listId(cucumber))).toMatchObject({
      state: 'done',
      doneBy: 'person-1',
      doneAt: NOW.toISOString(),
    });
    expect(rowOf(purchase, undo.purchaseId)).toMatchObject({
      itemId: cucumber,
      purchasedBy: 'person-1',
    });
    expect(rowOf(pantryItem, stockId(cucumber))).toMatchObject({
      status: 'available',
      locationId: shelf,
      bestBefore: '2026-12-15', // Gurke hält geschätzt 5 Tage
    });
  });

  it('stellt Status und MHD des Vorrats beim Rückgängig wieder her', () => {
    const cucumber = givenItem('Gurke');
    addItemToList(actor, cucumber, '2 Stück');
    checkOff(actor, listId(cucumber));
    setPantryBestBefore(stockId(cucumber), '2026-12-24');
    addItemToList(actor, cucumber, '3 Stück');
    const undo = checkOff(actor, listId(cucumber))!;
    expect(rowOf(pantryItem, stockId(cucumber))?.bestBefore).toBe('2026-12-15');

    undoCheckOff(undo);
    expect(rowOf(shoppingItem, listId(cucumber))).toMatchObject({
      state: 'open',
      note: '3 Stück',
      doneAt: null,
      doneBy: null,
    });
    expect(rowOf(purchase, undo.purchaseId)?.deletedAt).not.toBeNull();
    expect(rowOf(pantryItem, stockId(cucumber))).toMatchObject({
      status: 'available',
      bestBefore: '2026-12-24',
    });
  });

  it('löscht beim Nachkauf das alte MHD und stellt es beim Rückgängig wieder her', () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, null);
    checkOff(actor, listId(milk));
    setPantryBestBefore(stockId(milk), '2026-12-08');
    addItemToList(actor, milk, null);
    const undo = checkOff(actor, listId(milk))!;
    expect(rowOf(pantryItem, stockId(milk))?.bestBefore).toBeNull();

    undoCheckOff(undo);
    expect(rowOf(pantryItem, stockId(milk))?.bestBefore).toBe('2026-12-08');
  });

  it('blendet einen neu entstandenen Vorratseintrag beim Rückgängig aus, statt ihn zu löschen', () => {
    const rice = givenItem('Reis');
    addItemToList(actor, rice, null);
    undoCheckOff(checkOff(actor, listId(rice))!);
    expect(rowOf(pantryItem, stockId(rice))?.deletedAt).not.toBeNull();

    // Beim nächsten Kauf lebt derselbe Eintrag wieder auf.
    checkOff(actor, listId(rice));
    expect(rowOf(pantryItem, stockId(rice))).toMatchObject({
      status: 'available',
      deletedAt: null,
    });
    expect(rowsOf(pantryItem)).toHaveLength(1);
  });

  it('lässt den Vorrat in Ruhe, wenn der Artikel dort nicht geführt wird', () => {
    const paper = givenItem('Geschenkpapier', { trackInPantry: false });
    addItemToList(actor, paper, null);
    checkOff(actor, listId(paper));
    expect(rowsOf(pantryItem)).toEqual([]);
    expect(rowsOf(purchase)).toHaveLength(1);
  });

  it('hakt nur offene Einträge ab', () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, null);
    checkOff(actor, listId(milk));
    expect(checkOff(actor, listId(milk))).toBeNull();
    expect(checkOff(actor, 'gibt-es-nicht')).toBeNull();
    expect(rowsOf(purchase)).toHaveLength(1);
  });
});

describe('Tipp in „Zuletzt gekauft“', () => {
  it('nimmt ein gerade erfolgtes Abhaken samt Kauf zurück', () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, null);
    const { purchaseId } = checkOff(actor, listId(milk))!;
    tapRecentlyBought(actor, listId(milk), milk);
    expect(rowOf(shoppingItem, listId(milk))?.state).toBe('open');
    expect(rowOf(purchase, purchaseId)?.deletedAt).not.toBeNull();
  });

  it('öffnet den Eintrag später nur wieder, der Kauf bleibt', () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, '1 l');
    const { purchaseId } = checkOff(actor, listId(milk))!;
    jest.setSystemTime(NOW.getTime() + 60 * 60 * 1000);
    tapRecentlyBought(actor, listId(milk), milk);
    expect(rowOf(shoppingItem, listId(milk))).toMatchObject({ state: 'open', note: null });
    expect(rowOf(purchase, purchaseId)?.deletedAt).toBeNull();
  });
});

describe('Import einer Liste', () => {
  it('nimmt neue, ergänzte und wieder geöffnete Einträge zurück', () => {
    const milk = givenItem('Milch');
    const rice = givenItem('Reis');
    addItemToList(actor, milk, '1 l');
    addItemToList(actor, rice, null);
    checkOff(actor, listId(rice));

    const { results, undo } = addImportedToList(actor, [
      { itemId: milk, name: 'Milch', quantity: '2 l' },
      { itemId: rice, name: 'Reis', quantity: '500 g' },
      { itemId: null, name: 'Hefe', quantity: ' ' },
    ]);
    expect(results.map((r) => r.kind)).toEqual(['alreadyOpen', 'reopen', 'create']);

    expect(undoImport(undo)).toBe(3);
    expect(rowOf(shoppingItem, listId(milk))).toMatchObject({ state: 'open', note: '1 l' });
    expect(rowOf(shoppingItem, listId(rice))).toMatchObject({
      state: 'done',
      doneBy: 'person-1',
    });
    expect(rowOf(shoppingItem, results[2].shoppingItemId)?.state).toBe('removed');
  });

  it('lässt Einträge stehen, die seit dem Import geändert wurden', () => {
    const { results, undo } = addImportedToList(actor, [
      { itemId: null, name: 'Hefe', quantity: '' },
      { itemId: null, name: 'Mehl', quantity: '' },
    ]);
    checkOff(actor, results[0].shoppingItemId);
    expect(undoImport(undo)).toBe(1);
    expect(rowOf(shoppingItem, results[0].shoppingItemId)?.state).toBe('done');
  });

  it('merkt sich bei doppelten Zeilen den Stand vor dem Import', () => {
    const milk = givenItem('Milch');
    const { undo } = addImportedToList(actor, [
      { itemId: milk, name: 'Milch', quantity: '1 l' },
      { itemId: milk, name: 'Milch', quantity: '2 l' },
    ]);
    expect(rowOf(shoppingItem, listId(milk))?.note).toBe('1 l; 2 l');
    expect(undoImport(undo)).toBe(1);
    expect(rowOf(shoppingItem, listId(milk))?.state).toBe('removed');
  });
});

describe('Bearbeiten', () => {
  it('entfernt nie hart, und Rückgängig behält die Menge', () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, null);
    setShoppingNote(listId(milk), '3 l');
    expect(removeFromList(listId(milk))).toBe(true);
    expect(removeFromList(listId(milk))).toBe(false);
    expect(rowOf(shoppingItem, listId(milk))).toMatchObject({ state: 'removed', deletedAt: null });
    restoreToList(listId(milk));
    expect(rowOf(shoppingItem, listId(milk))).toMatchObject({ state: 'open', note: '3 l' });
  });

  it('holt Erledigtes nicht über „Entfernen rückgängig“ zurück', () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, null);
    checkOff(actor, listId(milk));
    restoreToList(listId(milk));
    expect(rowOf(shoppingItem, listId(milk))?.state).toBe('done');
  });

  it('ändert Kategorie und Reihenfolge und liefert sie dem Mengen-Dialog', () => {
    const dairy = givenGroup(category, 'Milchprodukte', 0);
    const drinks = givenGroup(category, 'Getränke', 1);
    const milk = givenItem('Milch', { categoryId: drinks });
    addItemToList(actor, milk, '1 l');
    setItemCategory(milk, dairy);
    saveCategoryOrder([{ id: dairy, sortOrder: 5 }]);
    saveCategoryOrder([]);
    expect(rowOf(category, dairy)?.sortOrder).toBe(5);
    expect(getQuantityContext(listId(milk))).toMatchObject({
      itemName: 'Milch',
      categoryName: 'Milchprodukte',
      note: '1 l',
    });
    expect(getItemContext(milk)?.categoryName).toBe('Milchprodukte');
    expect(getQuantityContext('gibt-es-nicht')).toBeNull();
    expect(getItemContext('gibt-es-nicht')).toBeNull();
  });
});

describe('Atomar', () => {
  it('schreibt weder Zeilen noch Outbox, wenn mittendrin etwas scheitert', () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, null);
    const before = outboxEntries().length;
    db.run('create trigger kein_kauf before insert on purchase begin select raise(abort, 1); end');
    try {
      expect(() => checkOff(actor, listId(milk))).toThrow();
    } finally {
      db.run('drop trigger kein_kauf');
    }
    expect(rowOf(shoppingItem, listId(milk))?.state).toBe('open');
    expect(outboxEntries()).toHaveLength(before);
  });
});

describe('Startdaten', () => {
  it('spielt sie genau einmal ein und legt alles in die Outbox', () => {
    expect(seedHousehold(HH)).toBe(true);
    const items = rowsOf(item).length;
    expect(items).toBeGreaterThan(100);
    expect(db.select().from(outbox).all()).toHaveLength(
      items + rowsOf(category).length + rowsOf(storageLocation).length,
    );
    expect(seedHousehold(HH)).toBe(false);
    expect(rowsOf(item)).toHaveLength(items);
  });

  it('holt ausstehende Startdaten nach und rät danach Kategorien', () => {
    seedIfPending(HH);
    expect(rowsOf(category)).toEqual([]);
    markSeedPending(HH);
    seedIfPending(HH);
    seedIfPending(HH);
    expect(rowsOf(category).length).toBeGreaterThan(0);
    const { itemId } = addTextToList(actor, 'Strauchtomaten')!;
    const guessed = rowOf(item, itemId)?.categoryId;
    expect(rowsOf(category).map((c) => c.id)).toContain(guessed);
  });
});
