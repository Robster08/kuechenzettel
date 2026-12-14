/**
 * Vorrat auf der lokalen Datenbank: Lesen (reaktiv) und Schreiben (Transaktion + Outbox).
 * Die Regeln selbst stehen als reine Funktionen in src/domain/pantry.ts.
 */
import { and, asc, eq, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { perItemId } from '@/domain/ids';
import { decidePantryAdd, type PantryAddDecision } from '@/domain/pantry';
import { parseQuickInput, type PantryStatus } from '@/domain/shopping';

import { db, type Transaction } from './client';
import { insertWithOutbox, updateWithOutbox } from './outbox';
import { item, pantryItem, storageLocation } from './schema';
import { findOrCreateItem, knownItemNames, type Actor } from './shopping';

// ---------------------------------------------------------------------------
// Lesen
// ---------------------------------------------------------------------------

/** Alle Vorratseinträge des Haushalts mit Artikelname (nur Artikel, die im Vorrat geführt werden). */
export function usePantryItems(householdId: string) {
  const { data } = useLiveQuery(
    db
      .select({
        id: pantryItem.id,
        itemId: pantryItem.itemId,
        itemName: item.name,
        status: pantryItem.status,
        bestBefore: pantryItem.bestBefore,
        locationId: pantryItem.locationId,
      })
      .from(pantryItem)
      .innerJoin(item, eq(item.id, pantryItem.itemId))
      .where(
        and(
          eq(pantryItem.householdId, householdId),
          isNull(pantryItem.deletedAt),
          isNull(item.deletedAt),
          eq(item.trackInPantry, true),
        ),
      ),
    [householdId],
  );
  return data;
}

export function useStorageLocations(householdId: string) {
  const { data } = useLiveQuery(
    db
      .select({
        id: storageLocation.id,
        name: storageLocation.name,
        sortOrder: storageLocation.sortOrder,
      })
      .from(storageLocation)
      .where(and(eq(storageLocation.householdId, householdId), isNull(storageLocation.deletedAt)))
      .orderBy(asc(storageLocation.sortOrder)),
    [householdId],
  );
  return data;
}

// ---------------------------------------------------------------------------
// Status ändern (C2)
// ---------------------------------------------------------------------------

export function setPantryStatus(pantryItemId: string, status: PantryStatus): void {
  db.transaction((tx) => {
    updateWithOutbox(tx, pantryItem, pantryItemId, { status }, new Date().toISOString());
  });
}

// ---------------------------------------------------------------------------
// Hinzufügen (C6)
// ---------------------------------------------------------------------------

export type PantryAddResult = {
  kind: PantryAddDecision['kind'];
  pantryItemId: string;
  itemName: string;
  createdItem: boolean;
};

/** Setzt einen bekannten Artikel auf „da“ (Tipp auf einen Vorschlag). */
export function addItemToPantry(actor: Actor, itemId: string): PantryAddResult {
  return db.transaction((tx) => addInTx(tx, actor, itemId, false));
}

/**
 * Schnell-Eingabe + Enter im Vorrat. Wie bei der Liste wird eine Spezifikation („Milch 2 l“)
 * abgetrennt – der Vorrat kennt keine Mengen, sie wird verworfen. Unbekannte Artikel werden angelegt.
 */
export function addTextToPantry(actor: Actor, text: string): PantryAddResult | null {
  return db.transaction((tx) => {
    const parsed = parseQuickInput(text, knownItemNames(tx, actor.householdId));
    if (!parsed.name) return null;
    const { itemId, created } = findOrCreateItem(tx, actor.householdId, parsed.name);
    return addInTx(tx, actor, itemId, created);
  });
}

function addInTx(
  tx: Transaction,
  actor: Actor,
  itemId: string,
  createdItem: boolean,
): PantryAddResult {
  const now = new Date().toISOString();
  const id = perItemId('pantry_item', actor.householdId, itemId);
  const [itemRow] = tx
    .select({
      name: item.name,
      defaultLocationId: item.defaultLocationId,
      trackInPantry: item.trackInPantry,
    })
    .from(item)
    .where(eq(item.id, itemId))
    .all();
  const [existing] = tx
    .select({ status: pantryItem.status, deletedAt: pantryItem.deletedAt })
    .from(pantryItem)
    .where(eq(pantryItem.id, id))
    .all();

  // Wer etwas ausdrücklich in den Vorrat legt, will es dort auch sehen.
  if (itemRow && !itemRow.trackInPantry) {
    updateWithOutbox(tx, item, itemId, { trackInPantry: true }, now);
  }

  const decision = decidePantryAdd(existing ?? null);
  const locationId = itemRow?.defaultLocationId ?? null;
  if (decision.kind === 'create') {
    insertWithOutbox(
      tx,
      pantryItem,
      [
        {
          id,
          householdId: actor.householdId,
          itemId,
          locationId,
          status: 'available',
          createdAt: now,
          updatedAt: now,
        },
      ],
      now,
    );
  } else if (decision.kind === 'revive') {
    updateWithOutbox(
      tx,
      pantryItem,
      id,
      { status: 'available', locationId, bestBefore: null, deletedAt: null },
      now,
    );
  } else if (decision.kind === 'restock') {
    updateWithOutbox(tx, pantryItem, id, { status: 'available' }, now);
  }

  return { kind: decision.kind, pantryItemId: id, itemName: itemRow?.name ?? '', createdItem };
}
