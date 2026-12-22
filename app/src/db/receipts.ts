/**
 * Kassenbon-Import auf der lokalen Datenbank: Kontext lesen und das Bestätigte in einer Transaktion
 * speichern. Regeln: src/domain/receiptMatch.ts.
 */
import { and, asc, desc, eq, gte, isNotNull, isNull, lte } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { newId, perItemId } from '@/domain/ids';
import {
  joinReceiptNames,
  purchaseForReceipt,
  purchaseWindow,
  splitReceiptNames,
  type BoughtItem,
  type ReceiptPurchase,
} from '@/domain/receiptMatch';

import { db, type Transaction } from './client';
import { insertWithOutbox, updateWithOutbox } from './outbox';
import { item, pantryItem, purchase, shoppingItem } from './schema';
import { findOrCreateItem, stockInTx, type Actor } from './shopping';

type Reader = Pick<Transaction, 'select'>;

/** Artikel je Bon-Name aus früheren Importen; der jüngste Kauf gewinnt. */
export function knownReceiptNames(householdId: string): Map<string, string> {
  const rows = db
    .select({ itemId: purchase.itemId, receiptNames: purchase.receiptNames })
    .from(purchase)
    .innerJoin(item, and(eq(item.id, purchase.itemId), isNull(item.deletedAt)))
    .where(
      and(
        eq(purchase.householdId, householdId),
        isNotNull(purchase.receiptNames),
        isNull(purchase.deletedAt),
      ),
    )
    .orderBy(asc(purchase.purchasedAt), asc(purchase.updatedAt))
    .all();
  return new Map(
    rows.flatMap((r) => splitReceiptNames(r.receiptNames).map((n) => [n, r.itemId] as const)),
  );
}

/** Käufe im Zeitraum des Bons, neueste zuerst. */
export function boughtAround(
  householdId: string,
  purchasedAt: string,
  reader: Reader = db,
): BoughtItem[] {
  const { from, to } = purchaseWindow(purchasedAt);
  return reader
    .select({
      purchaseId: purchase.id,
      itemId: purchase.itemId,
      itemName: item.name,
      receiptNames: purchase.receiptNames,
    })
    .from(purchase)
    .innerJoin(item, eq(item.id, purchase.itemId))
    .where(
      and(
        eq(purchase.householdId, householdId),
        isNull(purchase.deletedAt),
        gte(purchase.purchasedAt, from),
        lte(purchase.purchasedAt, to),
      ),
    )
    .orderBy(desc(purchase.purchasedAt))
    .all();
}

/**
 * Speichert den geprüften Bon in einer Transaktion:
 * - abgehakter Artikel: Menge und Bon-Namen an den vorhandenen Kauf,
 * - nur auf dem Bon: Kauf anlegen, offenen Listeneintrag erledigen, Vorrat → „da“,
 * - `notBought` (abgehakt, aber nicht gekauft): Kauf zurücknehmen, wieder auf die Liste, Vorrat → „leer“.
 * Derselbe Bon noch einmal importiert ändert nur die vorhandenen Käufe.
 */
export function saveReceipt(
  actor: Actor,
  purchasedAt: string,
  purchases: ReceiptPurchase[],
  notBought: BoughtItem[],
): void {
  db.transaction((tx) => {
    const now = new Date().toISOString();
    const bought = boughtAround(actor.householdId, purchasedAt, tx);
    for (const p of purchases) {
      const itemId = p.itemId ?? findOrCreateItem(tx, actor.householdId, p.name).itemId;
      const fields = {
        quantity: p.quantity || null,
        receiptNames: joinReceiptNames(p.receiptNames),
      };
      const existing = purchaseForReceipt(
        bought.filter((b) => b.itemId === itemId),
        p.receiptNames,
      );
      if (existing) {
        updateWithOutbox(tx, purchase, existing, fields, now);
        continue;
      }
      insertWithOutbox(
        tx,
        purchase,
        [
          {
            id: newId(),
            householdId: actor.householdId,
            itemId,
            purchasedAt,
            purchasedBy: actor.userId,
            ...fields,
            createdAt: now,
            updatedAt: now,
          },
        ],
        now,
      );
      finishOnList(tx, actor, itemId, purchasedAt, now);
      stockFromReceipt(tx, actor.householdId, itemId, purchasedAt, now);
    }
    for (const b of notBought) putBack(tx, actor.householdId, b, now);
  });
}

/** Offen auf der Liste vergessen abzuhaken → erledigt. Nach dem Kauf Geändertes bleibt offen. */
function finishOnList(
  tx: Transaction,
  actor: Actor,
  itemId: string,
  purchasedAt: string,
  now: string,
): void {
  const id = perItemId('shopping_item', actor.householdId, itemId);
  const [entry] = tx
    .select({ state: shoppingItem.state, updatedAt: shoppingItem.updatedAt })
    .from(shoppingItem)
    .where(and(eq(shoppingItem.id, id), isNull(shoppingItem.deletedAt)))
    .all();
  if (entry?.state !== 'open' || isAfter(entry.updatedAt, purchasedAt)) return;
  updateWithOutbox(
    tx,
    shoppingItem,
    id,
    { state: 'done', doneAt: purchasedAt, doneBy: actor.userId },
    now,
  );
}

/** Spontankauf in den Vorrat – außer der Eintrag wurde seit dem Kauf schon angefasst. */
function stockFromReceipt(
  tx: Transaction,
  householdId: string,
  itemId: string,
  purchasedAt: string,
  now: string,
): void {
  const [row] = tx
    .select({
      itemId: item.id,
      itemName: item.name,
      trackInPantry: item.trackInPantry,
      defaultLocationId: item.defaultLocationId,
    })
    .from(item)
    .where(eq(item.id, itemId))
    .all();
  const [pantry] = tx
    .select({ updatedAt: pantryItem.updatedAt })
    .from(pantryItem)
    .where(eq(pantryItem.id, perItemId('pantry_item', householdId, itemId)))
    .all();
  if (!row || (pantry && isAfter(pantry.updatedAt, purchasedAt))) return;
  stockInTx(tx, householdId, row, new Date(purchasedAt), now);
}

function putBack(tx: Transaction, householdId: string, b: BoughtItem, now: string): void {
  updateWithOutbox(tx, purchase, b.purchaseId, { deletedAt: now }, now);
  const listId = perItemId('shopping_item', householdId, b.itemId);
  const [entry] = tx
    .select({ state: shoppingItem.state })
    .from(shoppingItem)
    .where(and(eq(shoppingItem.id, listId), isNull(shoppingItem.deletedAt)))
    .all();
  if (entry?.state === 'done') {
    updateWithOutbox(tx, shoppingItem, listId, { state: 'open', doneAt: null, doneBy: null }, now);
  }
  const pantryId = perItemId('pantry_item', householdId, b.itemId);
  const [pantry] = tx
    .select({ status: pantryItem.status })
    .from(pantryItem)
    .where(and(eq(pantryItem.id, pantryId), isNull(pantryItem.deletedAt)))
    .all();
  if (pantry?.status === 'available') {
    updateWithOutbox(tx, pantryItem, pantryId, { status: 'empty', bestBefore: null }, now);
  }
}

/** Zeitstempel vergleichen: lokal „…Z“ mit Millisekunden, vom Server „…+00:00“ mit Mikrosekunden. */
function isAfter(a: string, b: string): boolean {
  return Date.parse(a.replace(/(\.\d{3})\d+/, '$1')) > Date.parse(b);
}

/** Letzter Kauf mit Menge – für „Zuletzt gekauft“ in der Vorratsdetailansicht. */
export function useLastPurchase(householdId: string, itemId: string) {
  const { data } = useLiveQuery(
    db
      .select({ purchasedAt: purchase.purchasedAt, quantity: purchase.quantity })
      .from(purchase)
      .where(
        and(
          eq(purchase.householdId, householdId),
          eq(purchase.itemId, itemId),
          isNull(purchase.deletedAt),
        ),
      )
      .orderBy(desc(purchase.purchasedAt))
      .limit(1),
    [householdId, itemId],
  );
  return data[0] ?? null;
}
