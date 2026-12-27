/**
 * Vorrat auf der lokalen Datenbank: Lesen (reaktiv) und Schreiben (Transaktion + Outbox).
 * Die Regeln selbst stehen als reine Funktionen in src/domain/pantry.ts.
 */
import { and, asc, eq, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo } from 'react';

import { newId, perItemId } from '@/domain/ids';
import {
  checkLocationName,
  decidePantryAdd,
  listEffectOfPantryStatus,
  nextSortOrder,
  type LocationNameProblem,
  type ListEffect,
  type PantryAddDecision,
  type ShoppingSnapshot,
} from '@/domain/pantry';
import type { ItemStock } from '@/domain/recipeSuggest';
import { estimateBestBefore } from '@/domain/shelfLife';
import { parseQuickInput, type PantryStatus } from '@/domain/shopping';

import { db, type Transaction } from './client';
import { useLiveRows } from './live';
import { insertWithOutbox, updateWithOutbox } from './outbox';
import { item, pantryItem, shoppingItem, storageLocation } from './schema';
import { findOrCreateItem, knownItemNames, type Actor } from './shopping';

// ---------------------------------------------------------------------------
// Lesen
// ---------------------------------------------------------------------------

/**
 * Alle Vorratseinträge des Haushalts mit Artikelname (nur Artikel, die im Vorrat geführt werden)
 * und ob der Artikel gerade offen auf der Einkaufsliste steht. Lädt auch neu, wenn sich nur
 * Artikel oder Liste ändern.
 */
export function usePantryItems(householdId: string) {
  return useLiveRows(
    db
      .select({
        id: pantryItem.id,
        itemId: pantryItem.itemId,
        itemName: item.name,
        status: pantryItem.status,
        bestBefore: pantryItem.bestBefore,
        locationId: pantryItem.locationId,
        autoAddToList: item.autoAddToList,
        /** Id des offenen Listeneintrags, falls der Artikel gerade auf der Liste steht. */
        onListId: shoppingItem.id,
      })
      .from(pantryItem)
      .innerJoin(item, eq(item.id, pantryItem.itemId))
      .leftJoin(
        shoppingItem,
        and(
          eq(shoppingItem.itemId, pantryItem.itemId),
          eq(shoppingItem.householdId, pantryItem.householdId),
          eq(shoppingItem.state, 'open'),
          isNull(shoppingItem.deletedAt),
        ),
      )
      .where(
        and(
          eq(pantryItem.householdId, householdId),
          isNull(pantryItem.deletedAt),
          isNull(item.deletedAt),
          eq(item.trackInPantry, true),
        ),
      ),
    [pantryItem, item, shoppingItem],
    householdId,
  );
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
// Status ändern (C2) mit Wirkung auf die Liste (C3)
// ---------------------------------------------------------------------------

/** Alles, was Rückgängig braucht, um eine Statusänderung samt Listen-Effekt zurückzunehmen. */
export type PantryChange = {
  pantryItemId: string;
  itemId: string;
  previousStatus: PantryStatus;
  shoppingItemId: string;
  list: ListEffect;
  itemName: string;
};

/**
 * Setzt den Status eines Vorratseintrags – in einer Transaktion zusammen mit der Einkaufsliste:
 * knapp/leer → auf die Liste, da → automatisch angelegten Eintrag entfernen.
 */
export function changePantryStatus(
  actor: Actor,
  pantryItemId: string,
  status: PantryStatus,
): PantryChange | null {
  return db.transaction((tx) =>
    changeStatusInTx(tx, actor, pantryItemId, status, new Date().toISOString()),
  );
}

/**
 * Mehrere Statusänderungen in einer Transaktion (z. B. „Gekocht“, D4) – je Eintrag wie
 * `changePantryStatus`. Gibt die Änderungen für ein gemeinsames Rückgängig zurück.
 */
export function changePantryStatuses(
  actor: Actor,
  changes: { pantryItemId: string; status: PantryStatus }[],
): PantryChange[] {
  if (changes.length === 0) return [];
  return db.transaction((tx) => {
    const now = new Date().toISOString();
    return changes
      .map((c) => changeStatusInTx(tx, actor, c.pantryItemId, c.status, now))
      .filter((c): c is PantryChange => c !== null);
  });
}

function changeStatusInTx(
  tx: Transaction,
  actor: Actor,
  pantryItemId: string,
  status: PantryStatus,
  now: string,
): PantryChange | null {
  const [row] = tx
    .select({ itemId: pantryItem.itemId, status: pantryItem.status, itemName: item.name })
    .from(pantryItem)
    .innerJoin(item, eq(item.id, pantryItem.itemId))
    .where(eq(pantryItem.id, pantryItemId))
    .all();
  if (!row) return null;
  updateWithOutbox(tx, pantryItem, pantryItemId, { status }, now);
  const { shoppingItemId, list } = applyListEffect(tx, actor, row.itemId, status, now);
  return {
    pantryItemId,
    itemId: row.itemId,
    previousStatus: row.status,
    shoppingItemId,
    list,
    itemName: row.itemName,
  };
}

/** Nimmt eine Statusänderung zurück: Vorrat wie vorher, Listeneintrag wie vorher. */
export function undoPantryChange(change: PantryChange): void {
  undoPantryChanges([change]);
}

/** Nimmt mehrere Statusänderungen in einer Transaktion zurück (in umgekehrter Reihenfolge). */
export function undoPantryChanges(changes: PantryChange[]): void {
  if (changes.length === 0) return;
  db.transaction((tx) => {
    const now = new Date().toISOString();
    for (const change of [...changes].reverse()) {
      updateWithOutbox(tx, pantryItem, change.pantryItemId, { status: change.previousStatus }, now);
      undoListEffect(tx, change.shoppingItemId, change.list, now);
    }
  });
}

/** Liest den Listeneintrag des Artikels und wendet die Regel C3 an. */
function applyListEffect(
  tx: Transaction,
  actor: Actor,
  itemId: string,
  status: PantryStatus,
  now: string,
): { shoppingItemId: string; list: ListEffect } {
  const shoppingItemId = perItemId('shopping_item', actor.householdId, itemId);
  const [itemRow] = tx
    .select({ autoAddToList: item.autoAddToList, trackInPantry: item.trackInPantry })
    .from(item)
    .where(eq(item.id, itemId))
    .all();
  const [shopping] = tx
    .select({
      state: shoppingItem.state,
      source: shoppingItem.source,
      note: shoppingItem.note,
      recipeId: shoppingItem.recipeId,
      addedBy: shoppingItem.addedBy,
      doneAt: shoppingItem.doneAt,
      doneBy: shoppingItem.doneBy,
      deletedAt: shoppingItem.deletedAt,
    })
    .from(shoppingItem)
    .where(eq(shoppingItem.id, shoppingItemId))
    .all();
  if (!itemRow) return { shoppingItemId, list: { kind: 'none' } };

  const list = listEffectOfPantryStatus(status, itemRow, shopping ?? null);
  const opened = {
    state: 'open' as const,
    source: 'pantry' as const,
    note: null,
    recipeId: null,
    addedBy: actor.userId,
    doneAt: null,
    doneBy: null,
    deletedAt: null,
  };
  if (list.kind === 'add' && list.previous === null) {
    insertWithOutbox(
      tx,
      shoppingItem,
      [
        {
          id: shoppingItemId,
          householdId: actor.householdId,
          itemId,
          ...opened,
          createdAt: now,
          updatedAt: now,
        },
      ],
      now,
      { appendNote: null }, // Menge des anderen Geräts nicht löschen
    );
  } else if (list.kind === 'add') {
    updateWithOutbox(tx, shoppingItem, shoppingItemId, opened, now, { appendNote: null });
  } else if (list.kind === 'remove') {
    updateWithOutbox(tx, shoppingItem, shoppingItemId, { state: 'removed' }, now);
  }
  return { shoppingItemId, list };
}

function undoListEffect(tx: Transaction, shoppingItemId: string, list: ListEffect, now: string) {
  if (list.kind === 'add') {
    // Nie hart löschen: ein neu angelegter Listeneintrag wird „entfernt“, sonst alter Stand.
    const previous: Partial<ShoppingSnapshot> = list.previous ?? { state: 'removed' };
    updateWithOutbox(tx, shoppingItem, shoppingItemId, previous, now);
  } else if (list.kind === 'remove') {
    updateWithOutbox(tx, shoppingItem, shoppingItemId, { state: 'open' }, now);
  }
}

// ---------------------------------------------------------------------------
// Detailansicht: Lagerort, MHD, Schalter (C3, C4, C5)
// ---------------------------------------------------------------------------

/**
 * Lagerort des Vorratseintrags ändern. Hat der Artikel noch keinen Standard-Lagerort, wird der
 * gewählte zum Standard – so landet er beim nächsten Nachfüllen gleich dort.
 */
export function setPantryLocation(pantryItemId: string, locationId: string | null): void {
  db.transaction((tx) => {
    const [row] = tx
      .select({ itemId: pantryItem.itemId, defaultLocationId: item.defaultLocationId })
      .from(pantryItem)
      .innerJoin(item, eq(item.id, pantryItem.itemId))
      .where(eq(pantryItem.id, pantryItemId))
      .all();
    if (!row) return;
    const now = new Date().toISOString();
    updateWithOutbox(tx, pantryItem, pantryItemId, { locationId }, now);
    if (locationId && !row.defaultLocationId) {
      updateWithOutbox(tx, item, row.itemId, { defaultLocationId: locationId }, now);
    }
  });
}

/** MHD setzen (`JJJJ-MM-TT`) oder entfernen (null). */
export function setPantryBestBefore(pantryItemId: string, bestBefore: string | null): void {
  db.transaction((tx) => {
    updateWithOutbox(tx, pantryItem, pantryItemId, { bestBefore }, new Date().toISOString());
  });
}

/**
 * Artikel automatisch nachkaufen oder nicht („Nicht nachkaufen“) – die Liste zieht sofort mit:
 * aus → ein vom Vorrat angelegter, offener Eintrag verschwindet; an → Knappes und Leeres kommt drauf.
 */
export function setAutoAddToList(actor: Actor, itemId: string, autoAddToList: boolean): void {
  db.transaction((tx) => {
    const now = new Date().toISOString();
    updateWithOutbox(tx, item, itemId, { autoAddToList }, now);
    const [pantry] = tx
      .select({ status: pantryItem.status })
      .from(pantryItem)
      .where(
        and(
          eq(pantryItem.id, perItemId('pantry_item', actor.householdId, itemId)),
          isNull(pantryItem.deletedAt),
        ),
      )
      .all();
    // Nicht nachkaufen wirkt auf die Liste wie „ist da“: nur automatisch Angelegtes fällt weg.
    if (pantry)
      applyListEffect(tx, actor, itemId, autoAddToList ? pantry.status : 'available', now);
  });
}

/**
 * „Nicht im Vorrat führen“: Der Artikel verschwindet aus dem Vorrat, der Eintrag bleibt aber
 * erhalten – Rückgängig (oder erneutes Hinzufügen) holt ihn mit Status und MHD zurück.
 */
export function setTrackInPantry(itemId: string, trackInPantry: boolean): void {
  db.transaction((tx) => {
    updateWithOutbox(tx, item, itemId, { trackInPantry }, new Date().toISOString());
  });
}

// ---------------------------------------------------------------------------
// Hinzufügen (C6)
// ---------------------------------------------------------------------------

export type PantryAddResult = {
  kind: PantryAddDecision['kind'];
  pantryItemId: string;
  itemName: string;
  /** Standard-Lagerort des Artikels (null = ohne) – für den Hinweis nach dem Neuanlegen. */
  locationName: string | null;
  createdItem: boolean;
  /** Wurde ein automatisch angelegter Listeneintrag entfernt (Artikel ist ja wieder da)? */
  removedFromList: boolean;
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
      locationName: storageLocation.name,
    })
    .from(item)
    .leftJoin(
      storageLocation,
      and(eq(storageLocation.id, item.defaultLocationId), isNull(storageLocation.deletedAt)),
    )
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
  // Wie beim Abhaken: frische Ware bekommt ein geschätztes MHD, sonst verfällt das alte.
  const bestBefore = itemRow ? estimateBestBefore(itemRow.name, new Date()) : null;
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
          bestBefore,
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
      { status: 'available', locationId, bestBefore, deletedAt: null },
      now,
    );
  } else if (decision.kind === 'restock') {
    updateWithOutbox(tx, pantryItem, id, { status: 'available', bestBefore }, now);
  }

  const { list } =
    decision.kind === 'alreadyAvailable'
      ? { list: { kind: 'none' } as ListEffect }
      : applyListEffect(tx, actor, itemId, 'available', now);
  return {
    kind: decision.kind,
    pantryItemId: id,
    itemName: itemRow?.name ?? '',
    locationName: itemRow?.locationName ?? null,
    createdItem,
    removedFromList: list.kind === 'remove',
  };
}

// ---------------------------------------------------------------------------
// Lagerorte verwalten (C5)
// ---------------------------------------------------------------------------

function activeLocations(tx: Transaction, householdId: string) {
  return tx
    .select({
      id: storageLocation.id,
      name: storageLocation.name,
      sortOrder: storageLocation.sortOrder,
    })
    .from(storageLocation)
    .where(and(eq(storageLocation.householdId, householdId), isNull(storageLocation.deletedAt)))
    .all();
}

/** Legt einen Lagerort am Ende der Reihenfolge an; liefert ein Problem statt zu speichern. */
export function addStorageLocation(householdId: string, name: string): LocationNameProblem | null {
  return db.transaction((tx) => {
    const existing = activeLocations(tx, householdId);
    const problem = checkLocationName(name, existing);
    if (problem) return problem;
    const now = new Date().toISOString();
    insertWithOutbox(
      tx,
      storageLocation,
      [
        {
          id: newId(),
          householdId,
          name: name.trim(),
          sortOrder: nextSortOrder(existing),
          createdAt: now,
          updatedAt: now,
        },
      ],
      now,
    );
    return null;
  });
}

export function renameStorageLocation(
  householdId: string,
  id: string,
  name: string,
): LocationNameProblem | null {
  return db.transaction((tx) => {
    const problem = checkLocationName(name, activeLocations(tx, householdId), id);
    if (problem) return problem;
    updateWithOutbox(tx, storageLocation, id, { name: name.trim() }, new Date().toISOString());
    return null;
  });
}

/** Speichert eine neue Reihenfolge (nur die geänderten Lagerorte, siehe domain `moveCategory`). */
export function saveLocationOrder(changes: { id: string; sortOrder: number }[]): void {
  if (changes.length === 0) return;
  db.transaction((tx) => {
    const now = new Date().toISOString();
    for (const change of changes) {
      updateWithOutbox(tx, storageLocation, change.id, { sortOrder: change.sortOrder }, now);
    }
  });
}

/** Wie viele Vorratseinträge liegen an diesem Lagerort? (für die Rückfrage beim Löschen) */
export function countPantryAtLocation(locationId: string): number {
  return db
    .select({ id: pantryItem.id })
    .from(pantryItem)
    .where(and(eq(pantryItem.locationId, locationId), isNull(pantryItem.deletedAt)))
    .all().length;
}

/**
 * Löscht einen Lagerort (weich, `deleted_at`). Vorratseinträge dort werden „Ohne Lagerort“,
 * Artikel verlieren ihn als Standard – in derselben Transaktion, damit beide Geräte dasselbe sehen.
 */
export function deleteStorageLocation(locationId: string): void {
  db.transaction((tx) => {
    const now = new Date().toISOString();
    updateWithOutbox(tx, storageLocation, locationId, { deletedAt: now }, now);
    const entries = tx
      .select({ id: pantryItem.id })
      .from(pantryItem)
      .where(eq(pantryItem.locationId, locationId))
      .all();
    for (const e of entries) updateWithOutbox(tx, pantryItem, e.id, { locationId: null }, now);
    const items = tx
      .select({ id: item.id })
      .from(item)
      .where(eq(item.defaultLocationId, locationId))
      .all();
    for (const i of items) updateWithOutbox(tx, item, i.id, { defaultLocationId: null }, now);
  });
}

/**
 * Bestand je Artikel (im Vorrat geführt? Status) – für „Was fehlt?“ bei Rezeptvorschlägen.
 * Auch Artikel ohne Vorratseintrag, damit nicht geführte (z. B. Salz) nicht als fehlend gelten.
 */
export function useItemStock(householdId: string): ReadonlyMap<string, ItemStock> {
  const rows = useLiveRows(
    db
      .select({
        itemId: item.id,
        trackInPantry: item.trackInPantry,
        status: pantryItem.status,
      })
      .from(item)
      .leftJoin(pantryItem, and(eq(pantryItem.itemId, item.id), isNull(pantryItem.deletedAt)))
      .where(and(eq(item.householdId, householdId), isNull(item.deletedAt))),
    [item, pantryItem],
    householdId,
  );
  return useMemo(
    () =>
      new Map(rows.map((r) => [r.itemId, { trackInPantry: r.trackInPantry, status: r.status }])),
    [rows],
  );
}
