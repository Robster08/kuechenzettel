/** Kassenbon auf einer echten SQLite-Datenbank: Käufe ergänzen, nachtragen, zurücknehmen. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';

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
  stockId,
} from '@/testing/localDb';

import { addItemToPantry, changePantryStatus } from '../pantry';
import { boughtAround, knownReceiptNames, saveReceipt } from '../receipts';
import { item, pantryItem, purchase, shoppingItem } from '../schema';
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

const HOUR = 60 * 60 * 1000;
/** Bezahlt um 10 Uhr; der Bon wird meist etwas später importiert. */
const PAID = NOW.toISOString();
const at = (hours: number) => jest.setSystemTime(NOW.getTime() + hours * HOUR);

const line = (itemId: string | null, name: string, receiptName: string, quantity = '1') => ({
  itemId,
  name,
  quantity,
  receiptNames: [receiptName],
});

describe('Bon speichern', () => {
  it('ergänzt den Kauf eines abgehakten Artikels, statt einen zweiten anzulegen', () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, null);
    const { purchaseId } = checkOff(actor, listId(milk))!;
    at(1);
    saveReceipt(actor, PAID, [line(milk, 'Milch', 'KLC Milch 1,5%', '2 × 1 l')], []);
    expect(rowsOf(purchase)).toHaveLength(1);
    expect(rowOf(purchase, purchaseId)).toMatchObject({
      quantity: '2 × 1 l',
      receiptNames: 'KLC Milch 1,5%',
    });
  });

  it('trägt Spontankäufe nach: Kauf, Liste erledigt, Vorrat ab dem Kauftag', () => {
    at(-2);
    const cucumber = givenItem('Gurke');
    addItemToList(actor, cucumber, null);
    at(48);
    saveReceipt(actor, PAID, [line(cucumber, 'Gurke', 'Gurken St')], []);
    expect(rowsOf(purchase)[0]).toMatchObject({ purchasedAt: PAID, purchasedBy: 'person-1' });
    expect(rowOf(shoppingItem, listId(cucumber))).toMatchObject({ state: 'done', doneAt: PAID });
    expect(rowOf(pantryItem, stockId(cucumber))).toMatchObject({
      status: 'available',
      bestBefore: '2026-12-15',
    });
  });

  it('legt unbekannte Artikel an', () => {
    saveReceipt(actor, PAID, [line(null, 'Quark', 'Magerquark')], []);
    expect(rowsOf(item).map((i) => i.name)).toEqual(['Quark']);
    expect(rowsOf(purchase)[0].itemId).toBe(rowsOf(item)[0].id);
  });

  it('lässt in Ruhe, was nach dem Einkauf geändert wurde', () => {
    const rice = givenItem('Reis');
    addItemToPantry(actor, rice);
    at(1);
    changePantryStatus(actor, stockId(rice), 'empty'); // schon wieder aufgebraucht, neu auf der Liste
    at(2);
    saveReceipt(actor, PAID, [line(rice, 'Reis', 'Reis 1kg')], []);
    expect(rowOf(shoppingItem, listId(rice))?.state).toBe('open');
    expect(rowOf(pantryItem, stockId(rice))?.status).toBe('empty');
    expect(rowsOf(purchase)).toHaveLength(1);
  });

  it('legt beim zweiten Import desselben Bons keine Käufe doppelt an', () => {
    const milk = givenItem('Milch');
    const lines = [line(milk, 'Milch', 'KLC Milch'), line(null, 'Quark', 'Magerquark')];
    at(1);
    saveReceipt(actor, PAID, lines, []);
    at(2);
    saveReceipt(actor, PAID, lines, []);
    expect(rowsOf(purchase)).toHaveLength(2);
  });
});

describe('Abgehakt, aber nicht gekauft', () => {
  it('nimmt den Kauf zurück, setzt den Artikel auf die Liste und den Vorrat auf leer', () => {
    const cucumber = givenItem('Gurke');
    addItemToList(actor, cucumber, '2 Stück');
    checkOff(actor, listId(cucumber));
    at(1);
    saveReceipt(actor, PAID, [], boughtAround(HH, PAID));
    expect(rowsOf(purchase)[0].deletedAt).not.toBeNull();
    expect(rowOf(shoppingItem, listId(cucumber))).toMatchObject({
      state: 'open',
      note: '2 Stück',
      doneAt: null,
      doneBy: null,
    });
    expect(rowOf(pantryItem, stockId(cucumber))).toMatchObject({
      status: 'empty',
      bestBefore: null,
    });
    expect(boughtAround(HH, PAID)).toEqual([]);
  });
});

describe('Kontext für die Zuordnung', () => {
  it('findet nur Käufe rund um den Bon, neueste zuerst', () => {
    const [milk, rice, oil] = ['Milch', 'Reis', 'Öl'].map((name) => givenItem(name));
    for (const [itemId, hours] of [
      [oil, -48],
      [milk, -1],
      [rice, 1],
    ] as const) {
      at(hours);
      addItemToList(actor, itemId, null);
      checkOff(actor, listId(itemId));
    }
    expect(boughtAround(HH, PAID).map((b) => b.itemName)).toEqual(['Reis', 'Milch']);
    expect(boughtAround('anderer-haushalt', PAID)).toEqual([]);
  });

  it('merkt sich Bon-Namen; die jüngste Zuordnung gilt', () => {
    const milk = givenItem('Milch');
    const oat = givenItem('Hafermilch');
    saveReceipt(actor, PAID, [line(milk, 'Milch', 'KLC Drink')], []);
    at(24 * 7);
    const later = new Date().toISOString();
    saveReceipt(actor, later, [line(oat, 'Hafermilch', 'KLC Drink')], []);
    expect(knownReceiptNames(HH)).toEqual(new Map([['KLC Drink', oat]]));
  });
});

it('schickt neue Artikel vor den Käufen zum Server', () => {
  saveReceipt(actor, PAID, [line(null, 'Quark', 'Magerquark')], []);
  expect(outboxEntries().map((e) => e.tableName)).toEqual(['item', 'purchase', 'pantry_item']);
});
