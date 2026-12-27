/** Vorrat auf einer echten SQLite-Datenbank: Status, Wirkung auf die Liste, Lagerorte. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';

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
  addItemToPantry,
  addStorageLocation,
  addTextToPantry,
  changePantryStatus,
  changePantryStatuses,
  countPantryAtLocation,
  deleteStorageLocation,
  renameStorageLocation,
  saveLocationOrder,
  setAutoAddToList,
  setPantryBestBefore,
  setPantryLocation,
  setTrackInPantry,
  undoPantryChange,
  undoPantryChanges,
} from '../pantry';
import { item, pantryItem, shoppingItem, storageLocation } from '../schema';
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

/** Artikel, der als „da“ im Vorrat liegt. */
function givenStock(name: string, fields: Partial<typeof item.$inferInsert> = {}): string {
  const id = givenItem(name, fields);
  addItemToPantry(actor, id);
  return id;
}

describe('Status und Einkaufsliste (C3)', () => {
  it('setzt Leeres auf die Liste und nimmt es wieder herunter, wenn es da ist', () => {
    const rice = givenStock('Reis');
    changePantryStatus(actor, stockId(rice), 'empty');
    expect(rowOf(shoppingItem, listId(rice))).toMatchObject({ state: 'open', source: 'pantry' });
    // Hat das andere Gerät gerade eine Menge eingetragen, bleibt sie stehen.
    expect(outboxEntries().at(-1)?.fields).toMatchObject({ note_append: null });
    changePantryStatus(actor, stockId(rice), 'available');
    expect(rowOf(shoppingItem, listId(rice))?.state).toBe('removed');
  });

  it('lässt von Hand Eingetragenes stehen', () => {
    const rice = givenStock('Reis');
    addItemToList(actor, rice, '1 kg');
    changePantryStatus(actor, stockId(rice), 'low');
    changePantryStatus(actor, stockId(rice), 'available');
    expect(rowOf(shoppingItem, listId(rice))).toMatchObject({
      state: 'open',
      note: '1 kg',
      source: 'manual',
    });
  });

  it('beachtet „Nicht nachkaufen“', () => {
    const rice = givenStock('Reis');
    setAutoAddToList(actor, rice, false);
    changePantryStatus(actor, stockId(rice), 'empty');
    expect(rowsOf(shoppingItem)).toEqual([]);
  });

  it('nimmt mit „Nicht nachkaufen“ von der Liste, was der Vorrat draufgesetzt hat', () => {
    const filet = givenStock('Rinderfilet');
    changePantryStatus(actor, stockId(filet), 'empty');
    setAutoAddToList(actor, filet, false);
    expect(rowOf(shoppingItem, listId(filet))?.state).toBe('removed');
    expect(rowOf(pantryItem, stockId(filet))?.status).toBe('empty');

    setAutoAddToList(actor, filet, true); // Rückgängig
    expect(rowOf(shoppingItem, listId(filet))).toMatchObject({ state: 'open', source: 'pantry' });
  });

  it('lässt bei „Nicht nachkaufen“ von Hand Eingetragenes stehen und merkt es sich beim Kauf', () => {
    const filet = givenStock('Rinderfilet');
    addItemToList(actor, filet, '500 g');
    changePantryStatus(actor, stockId(filet), 'empty');
    setAutoAddToList(actor, filet, false);
    expect(rowOf(shoppingItem, listId(filet))).toMatchObject({ state: 'open', note: '500 g' });

    checkOff(actor, listId(filet));
    expect(rowOf(pantryItem, stockId(filet))?.status).toBe('available');
    changePantryStatus(actor, stockId(filet), 'empty');
    expect(rowOf(shoppingItem, listId(filet))?.state).toBe('done');
  });

  it('ändert nichts bei unbekanntem Eintrag', () => {
    expect(changePantryStatus(actor, 'gibt-es-nicht', 'empty')).toBeNull();
  });
});

describe('Rückgängig', () => {
  it('entfernt einen neu entstandenen Listeneintrag wieder', () => {
    const rice = givenStock('Reis');
    undoPantryChange(changePantryStatus(actor, stockId(rice), 'empty')!);
    expect(rowOf(pantryItem, stockId(rice))?.status).toBe('available');
    expect(rowOf(shoppingItem, listId(rice))?.state).toBe('removed');
  });

  it('stellt einen erledigten Listeneintrag samt Menge und Person wieder her', () => {
    const rice = givenItem('Reis');
    addItemToList(actor, rice, '1 kg');
    checkOff(actor, listId(rice));
    const before = rowOf(shoppingItem, listId(rice));
    const change = changePantryStatus(actor, stockId(rice), 'low')!;
    expect(rowOf(shoppingItem, listId(rice))).toMatchObject({ state: 'open', note: null });
    undoPantryChange(change);
    expect(rowOf(shoppingItem, listId(rice))).toEqual(before);
  });

  it('öffnet einen automatisch entfernten Eintrag wieder', () => {
    const rice = givenStock('Reis');
    changePantryStatus(actor, stockId(rice), 'empty');
    undoPantryChange(changePantryStatus(actor, stockId(rice), 'available')!);
    expect(rowOf(pantryItem, stockId(rice))?.status).toBe('empty');
    expect(rowOf(shoppingItem, listId(rice))?.state).toBe('open');
  });

  it('nimmt „Gekocht“ mit mehreren Änderungen am selben Artikel ganz zurück', () => {
    const rice = givenStock('Reis');
    const oil = givenStock('Öl');
    const changes = changePantryStatuses(actor, [
      { pantryItemId: stockId(rice), status: 'low' },
      { pantryItemId: stockId(oil), status: 'empty' },
      { pantryItemId: stockId(rice), status: 'empty' },
      { pantryItemId: 'gibt-es-nicht', status: 'empty' },
    ]);
    expect(changes).toHaveLength(3);
    undoPantryChanges(changes);
    expect(rowsOf(pantryItem).map((p) => p.status)).toEqual(['available', 'available']);
    expect(rowsOf(shoppingItem).map((s) => s.state)).toEqual(['removed', 'removed']);
    expect(changePantryStatuses(actor, [])).toEqual([]);
    undoPantryChanges([]);
  });
});

describe('Hinzufügen', () => {
  it('legt Unbekanntes an, frische Ware mit geschätztem MHD', () => {
    expect(addTextToPantry(actor, 'Gurke 2 Stück')).toMatchObject({
      kind: 'create',
      itemName: 'Gurke',
      createdItem: true,
    });
    expect(rowsOf(pantryItem)[0]).toMatchObject({ status: 'available', bestBefore: '2026-12-15' });
    expect(addTextToPantry(actor, ' ')).toBeNull();
  });

  it('füllt Leeres auf und nimmt den automatischen Listeneintrag herunter', () => {
    const rice = givenStock('Reis');
    changePantryStatus(actor, stockId(rice), 'empty');
    expect(addItemToPantry(actor, rice)).toMatchObject({ kind: 'restock', removedFromList: true });
    expect(addItemToPantry(actor, rice)).toMatchObject({
      kind: 'alreadyAvailable',
      removedFromList: false,
    });
  });

  it('löscht beim Auffüllen das alte MHD, lässt es bei schon Vorhandenem aber stehen', () => {
    const milk = givenStock('Milch');
    setPantryBestBefore(stockId(milk), '2026-12-08');
    addItemToPantry(actor, milk);
    expect(rowOf(pantryItem, stockId(milk))?.bestBefore).toBe('2026-12-08');

    changePantryStatus(actor, stockId(milk), 'empty');
    addItemToPantry(actor, milk);
    expect(rowOf(pantryItem, stockId(milk))).toMatchObject({
      status: 'available',
      bestBefore: null,
    });
  });

  it('holt nicht mehr geführte Artikel in den Vorrat zurück', () => {
    const rice = givenStock('Reis');
    setTrackInPantry(rice, false);
    addItemToPantry(actor, rice);
    expect(rowOf(item, rice)?.trackInPantry).toBe(true);
  });
});

describe('Lagerorte und MHD', () => {
  it('macht den ersten gewählten Lagerort zum Standard, den zweiten nicht', () => {
    const fridge = givenGroup(storageLocation, 'Kühlschrank');
    const cellar = givenGroup(storageLocation, 'Keller');
    const rice = givenStock('Reis');
    setPantryLocation(stockId(rice), fridge);
    setPantryLocation(stockId(rice), cellar);
    setPantryLocation('gibt-es-nicht', cellar);
    expect(rowOf(pantryItem, stockId(rice))?.locationId).toBe(cellar);
    expect(rowOf(item, rice)?.defaultLocationId).toBe(fridge);
    setPantryBestBefore(stockId(rice), '2027-01-31');
    expect(rowOf(pantryItem, stockId(rice))?.bestBefore).toBe('2027-01-31');
  });

  it('löst beim Löschen eines Lagerorts alle Verweise darauf', () => {
    const cellar = givenGroup(storageLocation, 'Keller');
    const rice = givenStock('Reis', { defaultLocationId: cellar });
    expect(countPantryAtLocation(cellar)).toBe(1);
    deleteStorageLocation(cellar);
    expect(rowOf(storageLocation, cellar)?.deletedAt).not.toBeNull();
    expect(rowOf(pantryItem, stockId(rice))?.locationId).toBeNull();
    expect(rowOf(item, rice)?.defaultLocationId).toBeNull();
    expect(countPantryAtLocation(cellar)).toBe(0);
  });

  it('legt an, benennt um und sortiert, aber nie doppelt oder leer', () => {
    expect(addStorageLocation(HH, ' Keller ')).toBeNull();
    expect(addStorageLocation(HH, 'keller')).toBe('duplicate');
    expect(addStorageLocation(HH, 'Regal')).toBeNull();
    const [cellar, shelf] = rowsOf(storageLocation);
    expect(cellar.name).toBe('Keller');
    expect(shelf.sortOrder).toBeGreaterThan(cellar.sortOrder);
    expect(renameStorageLocation(HH, shelf.id, 'KELLER')).toBe('duplicate');
    expect(renameStorageLocation(HH, shelf.id, '')).toBe('empty');
    expect(renameStorageLocation(HH, shelf.id, 'Speisekammer')).toBeNull();
    saveLocationOrder([{ id: shelf.id, sortOrder: 0 }]);
    saveLocationOrder([]);
    expect(rowOf(storageLocation, shelf.id)).toMatchObject({ name: 'Speisekammer', sortOrder: 0 });
  });
});
