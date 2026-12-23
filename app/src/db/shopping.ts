/**
 * Einkaufsliste auf der lokalen Datenbank: Lesen (reaktiv) und Schreiben (Transaktion + Outbox).
 * Die Regeln selbst stehen als reine Funktionen in src/domain/shopping.ts.
 */
import { and, asc, count, desc, eq, gte, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { guessCategory, CATEGORY_KEYWORDS } from '@/domain/categoryGuess';
import { newId, perItemId, seedId } from '@/domain/ids';
import { displayItemName, normalizeItemName } from '@/domain/names';
import { estimateBestBefore } from '@/domain/shelfLife';
import {
  decideAdd,
  pantryEffectOfCheckOff,
  parseQuickInput,
  importUndoChange,
  recentTapAction,
  type AddDecision,
  type PantryEffect,
  type ShoppingSnapshot,
  type ShoppingState,
} from '@/domain/shopping';

import { db, type Transaction } from './client';
import { useLiveRows } from './live';
import { insertWithOutbox, updateWithOutbox } from './outbox';
import { category, item, pantryItem, purchase, shoppingItem } from './schema';

/** Wer gerade arbeitet: Haushalt und angemeldeter Nutzer. */
export type Actor = { householdId: string; userId: string };

// ---------------------------------------------------------------------------
// Lesen
// ---------------------------------------------------------------------------

/**
 * Offene Listeneinträge mit Artikelname, Kategorie und Vorratsstatus. Lädt auch neu, wenn sich
 * nur Artikel oder Vorrat ändern (z. B. „da“ kommt vom anderen Gerät).
 */
export function useOpenShoppingItems(householdId: string) {
  return useLiveRows(
    db
      .select({
        id: shoppingItem.id,
        itemId: shoppingItem.itemId,
        itemName: item.name,
        note: shoppingItem.note,
        categoryId: item.categoryId,
        addedBy: shoppingItem.addedBy,
        source: shoppingItem.source,
        // Vorratsstatus für den Hinweis „da“ (C1); null = nicht im Vorrat oder nicht verfolgt.
        pantryStatus: pantryItem.status,
      })
      .from(shoppingItem)
      .innerJoin(item, eq(item.id, shoppingItem.itemId))
      .leftJoin(
        pantryItem,
        and(
          eq(pantryItem.itemId, shoppingItem.itemId),
          eq(pantryItem.householdId, shoppingItem.householdId),
          isNull(pantryItem.deletedAt),
          eq(item.trackInPantry, true),
        ),
      )
      .where(
        and(
          eq(shoppingItem.householdId, householdId),
          eq(shoppingItem.state, 'open'),
          isNull(shoppingItem.deletedAt),
        ),
      ),
    [shoppingItem, item, pantryItem],
    householdId,
  );
}

/**
 * „Zuletzt gekauft“: erledigte Einträge seit `cutoff` (siehe domain `recentCutoff`), neueste zuerst.
 */
export function useRecentlyBought(householdId: string, cutoff: string) {
  const { data } = useLiveQuery(
    db
      .select({
        id: shoppingItem.id,
        itemId: shoppingItem.itemId,
        itemName: item.name,
        doneAt: shoppingItem.doneAt,
      })
      .from(shoppingItem)
      .innerJoin(item, eq(item.id, shoppingItem.itemId))
      .where(
        and(
          eq(shoppingItem.householdId, householdId),
          eq(shoppingItem.state, 'done'),
          gte(shoppingItem.doneAt, cutoff),
          isNull(shoppingItem.deletedAt),
        ),
      )
      .orderBy(desc(shoppingItem.doneAt)),
    [householdId, cutoff],
  );
  return data;
}

export function useCategories(householdId: string) {
  const { data } = useLiveQuery(
    db
      .select({ id: category.id, name: category.name, sortOrder: category.sortOrder })
      .from(category)
      .where(and(eq(category.householdId, householdId), isNull(category.deletedAt)))
      .orderBy(asc(category.sortOrder)),
    [householdId],
  );
  return data;
}

/** Katalog für die Vorschläge, mit Kaufhäufigkeit aus dem Kauf-Log. */
export function useSearchableItems(householdId: string) {
  return useSearchableItemsQuery(householdId).data;
}

/**
 * Wie `useSearchableItems`, dazu `loaded`: false, solange die erste Abfrage läuft (die Liste ist
 * dann noch leer). Für Abläufe, die gleich beim Öffnen den Katalog brauchen (geteilter Import).
 */
export function useSearchableItemsLoaded(householdId: string) {
  const { data, updatedAt } = useSearchableItemsQuery(householdId);
  return { catalog: data, loaded: updatedAt !== undefined };
}

function useSearchableItemsQuery(householdId: string) {
  return useLiveQuery(
    db
      .select({
        id: item.id,
        name: item.name,
        nameNormalized: item.nameNormalized,
        purchaseCount: count(purchase.id),
      })
      .from(item)
      .leftJoin(purchase, and(eq(purchase.itemId, item.id), isNull(purchase.deletedAt)))
      .where(and(eq(item.householdId, householdId), isNull(item.deletedAt)))
      .groupBy(item.id),
    [householdId],
  );
}

// ---------------------------------------------------------------------------
// Hinzufügen
// ---------------------------------------------------------------------------

export type AddResult = {
  kind: AddDecision['kind'];
  /** Der Listeneintrag – z. B. um gleich danach eine Menge zu setzen. */
  shoppingItemId: string;
  itemId: string;
  itemName: string;
  /** Kategorie des Artikels (null = „Sonstiges“) – für den Hinweis nach dem Neuanlegen. */
  categoryName: string | null;
  createdItem: boolean;
  /** Nur bei „steht schon drauf“: wurde die Spezifikation ergänzt? */
  noteChanged: boolean;
};

/** Setzt einen bekannten Artikel auf die Liste (Tipp auf einen Vorschlag). */
export function addItemToList(actor: Actor, itemId: string, note: string | null): AddResult {
  return db.transaction((tx) => addInTx(tx, actor, itemId, note, false));
}

/**
 * Schnell-Eingabe + Enter: „Milch 2 l“ → Artikel „Milch“ mit Spezifikation „2 l“.
 * Unbekannte Artikel werden neu angelegt (Kategorie geraten, sonst „Sonstiges“).
 * `note` ersetzt die Spezifikation aus dem Text (z. B. aus dem Mengen-Dialog).
 */
export function addTextToList(actor: Actor, text: string, note?: string | null): AddResult | null {
  return db.transaction((tx) => {
    const parsed = parseQuickInput(text, knownItemNames(tx, actor.householdId));
    if (!parsed.name) return null;
    if (note !== undefined) parsed.note = note;

    const { itemId, created } = findOrCreateItem(tx, actor.householdId, parsed.name);
    return addInTx(tx, actor, itemId, parsed.note, created);
  });
}

/** Alles, was Rückgängig für einen Import braucht: je Listeneintrag Stand vorher und nachher. */
export type ImportUndo = {
  entries: {
    shoppingItemId: string;
    before: ShoppingSnapshot | null;
    after: { state: ShoppingState; note: string | null };
  }[];
};

const snapshotColumns = {
  state: shoppingItem.state,
  note: shoppingItem.note,
  source: shoppingItem.source,
  recipeId: shoppingItem.recipeId,
  addedBy: shoppingItem.addedBy,
  doneAt: shoppingItem.doneAt,
  doneBy: shoppingItem.doneBy,
  deletedAt: shoppingItem.deletedAt,
};

/**
 * Import (Einkaufsliste aus Text): setzt die ausgewählten Vorschläge in einer Transaktion auf die
 * Liste. Ohne itemId wird der Artikel per Name gesucht oder angelegt; steht er schon offen drauf,
 * wird die Menge nur ergänzt (wie bei der Schnell-Eingabe). Gibt zurück, was Rückgängig braucht.
 */
export function addImportedToList(
  actor: Actor,
  entries: { itemId: string | null; name: string; quantity: string }[],
): { results: AddResult[]; undo: ImportUndo } {
  return db.transaction((tx) => {
    const before = new Map<string, ShoppingSnapshot | null>();
    const results = entries.map((entry) => {
      const { itemId, created } = entry.itemId
        ? { itemId: entry.itemId, created: false }
        : findOrCreateItem(tx, actor.householdId, entry.name);
      const id = perItemId('shopping_item', actor.householdId, itemId);
      if (!before.has(id)) {
        const [row] = tx
          .select(snapshotColumns)
          .from(shoppingItem)
          .where(eq(shoppingItem.id, id))
          .all();
        before.set(id, row ?? null);
      }
      return addInTx(tx, actor, itemId, entry.quantity.trim() || null, created);
    });
    const undo: ImportUndo = {
      entries: [...before].map(([shoppingItemId, snapshot]) => {
        const [after] = tx
          .select({ state: shoppingItem.state, note: shoppingItem.note })
          .from(shoppingItem)
          .where(eq(shoppingItem.id, shoppingItemId))
          .all();
        return { shoppingItemId, before: snapshot, after: after ?? { state: 'open', note: null } };
      }),
    };
    return { results, undo };
  });
}

/**
 * Nimmt einen Import zurück (domain `importUndoChange`): neue Einträge → entfernt, alle anderen →
 * Stand von vorher. Einträge, die seit dem Import geändert wurden, bleiben. Neu angelegte
 * Katalogartikel bleiben im Katalog. Gibt die Zahl der zurückgenommenen Einträge zurück.
 */
export function undoImport(undo: ImportUndo): number {
  return db.transaction((tx) => {
    const now = new Date().toISOString();
    let count = 0;
    for (const entry of undo.entries) {
      const [current] = tx
        .select({ state: shoppingItem.state, note: shoppingItem.note })
        .from(shoppingItem)
        .where(eq(shoppingItem.id, entry.shoppingItemId))
        .all();
      const change = importUndoChange(entry.before, entry.after, current ?? null);
      if (!change) continue;
      updateWithOutbox(tx, shoppingItem, entry.shoppingItemId, change, now);
      count++;
    }
    return count;
  });
}

/** Normalisierte Namen aller Artikel des Haushalts – für `parseQuickInput`. */
export function knownItemNames(tx: Transaction, householdId: string): string[] {
  return tx
    .select({ nameNormalized: item.nameNormalized })
    .from(item)
    .where(and(eq(item.householdId, householdId), isNull(item.deletedAt)))
    .all()
    .map((row) => row.nameNormalized);
}

/**
 * Sucht den Artikel mit diesem Namen im Haushalt oder legt ihn neu an. Kategorie und
 * Standard-Lagerort werden geraten (domain `guessCategory`); ohne Treffer „Sonstiges“
 * und ohne Lagerort. Neue Artikel werden im Vorrat geführt.
 */
export function findOrCreateItem(
  tx: Transaction,
  householdId: string,
  name: string,
): { itemId: string; created: boolean } {
  const nameNormalized = normalizeItemName(name);
  const [existing] = tx
    .select({ id: item.id })
    .from(item)
    .where(
      and(
        eq(item.householdId, householdId),
        eq(item.nameNormalized, nameNormalized),
        isNull(item.deletedAt),
      ),
    )
    .all();
  if (existing) return { itemId: existing.id, created: false };

  const guess = guessCategory(
    name,
    tx
      .select({
        nameNormalized: item.nameNormalized,
        categoryId: item.categoryId,
        defaultLocationId: item.defaultLocationId,
      })
      .from(item)
      .where(and(eq(item.householdId, householdId), isNull(item.deletedAt)))
      .all(),
    keywordCategoryIds(tx, householdId),
  );
  const now = new Date().toISOString();
  const itemId = newId();
  insertWithOutbox(
    tx,
    item,
    [
      {
        id: itemId,
        householdId,
        name: displayItemName(name),
        nameNormalized,
        categoryId: guess.categoryId,
        defaultLocationId: guess.locationId,
        trackInPantry: true,
        autoAddToList: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    now,
  );
  return { itemId, created: true };
}

/**
 * Ordnet die Schlüssel der Stichwortliste den Kategorien des Haushalts zu. Die Kategorien aus
 * den Startdaten haben deterministische IDs (`seedId`); gelöschte fallen weg (→ null).
 */
function keywordCategoryIds(tx: Transaction, householdId: string): Record<string, string | null> {
  const active = new Set(
    tx
      .select({ id: category.id })
      .from(category)
      .where(and(eq(category.householdId, householdId), isNull(category.deletedAt)))
      .all()
      .map((c) => c.id),
  );
  return Object.fromEntries(
    Object.keys(CATEGORY_KEYWORDS).map((key) => {
      const id = seedId('category', householdId, key);
      return [key, active.has(id) ? id : null];
    }),
  );
}

function addInTx(
  tx: Transaction,
  actor: Actor,
  itemId: string,
  note: string | null,
  createdItem: boolean,
): AddResult {
  const now = new Date().toISOString();
  const id = perItemId('shopping_item', actor.householdId, itemId);
  const [itemRow] = tx
    .select({ name: item.name, categoryName: category.name })
    .from(item)
    .leftJoin(category, and(eq(category.id, item.categoryId), isNull(category.deletedAt)))
    .where(eq(item.id, itemId))
    .all();
  const [existing] = tx
    .select({ state: shoppingItem.state, note: shoppingItem.note })
    .from(shoppingItem)
    .where(eq(shoppingItem.id, id))
    .all();

  const decision = decideAdd(existing ?? null, note);
  const opened = {
    state: 'open' as const,
    note: decision.note,
    source: 'manual' as const,
    recipeId: null,
    addedBy: actor.userId,
    doneAt: null,
    doneBy: null,
    deletedAt: null,
  };

  if (decision.kind === 'create') {
    insertWithOutbox(
      tx,
      shoppingItem,
      [{ id, householdId: actor.householdId, itemId, ...opened, createdAt: now, updatedAt: now }],
      now,
      { appendNote: note },
    );
  } else if (decision.kind === 'reopen') {
    updateWithOutbox(tx, shoppingItem, id, opened, now, { appendNote: note });
  } else if (decision.noteChanged) {
    updateWithOutbox(tx, shoppingItem, id, { note: decision.note }, now, { appendNote: note });
  }

  return {
    kind: decision.kind,
    shoppingItemId: id,
    itemId,
    itemName: itemRow?.name ?? '',
    categoryName: itemRow?.categoryName ?? null,
    createdItem,
    noteChanged: decision.kind === 'alreadyOpen' && decision.noteChanged,
  };
}

// ---------------------------------------------------------------------------
// Abhaken und Rückgängig
// ---------------------------------------------------------------------------

/** Alles, was Rückgängig braucht, um das Abhaken exakt zurückzunehmen. */
export type CheckOffUndo = {
  shoppingItemId: string;
  purchaseId: string;
  pantryItemId: string;
  pantry: PantryEffect;
  /** MHD vor dem Abhaken, falls es durch die Schätzung frischer Ware ersetzt wurde. */
  previousBestBefore?: string | null;
};

/**
 * Abhaken auf diesem Gerät, für Rückgängig per Tipp in „Zuletzt gekauft“. Nur im Speicher:
 * Nach einem Neustart oder für Abhaken auf dem anderen Gerät heißt ein Tipp „wieder öffnen“.
 */
const recentCheckOffs = new Map<string, { undo: CheckOffUndo; at: number }>();

/**
 * Gekauftes in den Vorrat: Eintrag → „da“ (anlegen, falls nötig); frische Ware bekommt ein
 * geschätztes MHD ab dem Kauftag. Gibt zurück, was Rückgängig braucht.
 */
export function stockInTx(
  tx: Transaction,
  householdId: string,
  row: {
    itemId: string;
    itemName: string;
    trackInPantry: boolean;
    defaultLocationId: string | null;
  },
  boughtOn: Date,
  now: string,
): Pick<CheckOffUndo, 'pantryItemId' | 'pantry' | 'previousBestBefore'> {
  const pantryItemId = perItemId('pantry_item', householdId, row.itemId);
  const [pantry] = tx
    .select({
      status: pantryItem.status,
      deletedAt: pantryItem.deletedAt,
      bestBefore: pantryItem.bestBefore,
    })
    .from(pantryItem)
    .where(eq(pantryItem.id, pantryItemId))
    .all();
  const effect = pantryEffectOfCheckOff(row, pantry ?? null);
  // Frische Ware bekommt ein geschätztes MHD, damit sie unter „Zuerst verbrauchen“ auftaucht.
  const bestBefore = estimateBestBefore(row.itemName, boughtOn);
  let previousBestBefore: string | null | undefined;

  if (effect.kind === 'update') {
    if (bestBefore && pantry) previousBestBefore = pantry.bestBefore;
    updateWithOutbox(
      tx,
      pantryItem,
      pantryItemId,
      bestBefore ? { status: 'available', bestBefore } : { status: 'available' },
      now,
    );
  } else if (effect.kind === 'create' && pantry) {
    // Gelöschter Eintrag mit derselben (deterministischen) ID → wiederbeleben.
    updateWithOutbox(
      tx,
      pantryItem,
      pantryItemId,
      { status: 'available', locationId: effect.locationId, bestBefore, deletedAt: null },
      now,
    );
  } else if (effect.kind === 'create') {
    insertWithOutbox(
      tx,
      pantryItem,
      [
        {
          id: pantryItemId,
          householdId: householdId,
          itemId: row.itemId,
          locationId: effect.locationId,
          status: 'available',
          bestBefore,
          createdAt: now,
          updatedAt: now,
        },
      ],
      now,
    );
  }

  return { pantryItemId, pantry: effect, previousBestBefore };
}

/**
 * Hakt einen Eintrag ab – in einer Transaktion: Eintrag → erledigt, Kauf protokollieren,
 * Vorrat → „da“ (anlegen, falls nötig). Gibt zurück, was Rückgängig braucht.
 */
export function checkOff(actor: Actor, shoppingItemId: string): CheckOffUndo | null {
  const undo = db.transaction((tx): CheckOffUndo | null => {
    const [row] = tx
      .select({
        itemId: shoppingItem.itemId,
        itemName: item.name,
        state: shoppingItem.state,
        trackInPantry: item.trackInPantry,
        defaultLocationId: item.defaultLocationId,
      })
      .from(shoppingItem)
      .innerJoin(item, eq(item.id, shoppingItem.itemId))
      .where(eq(shoppingItem.id, shoppingItemId))
      .all();
    if (!row || row.state !== 'open') return null;

    const now = new Date().toISOString();
    updateWithOutbox(
      tx,
      shoppingItem,
      shoppingItemId,
      { state: 'done', doneAt: now, doneBy: actor.userId },
      now,
    );

    const purchaseId = newId();
    insertWithOutbox(
      tx,
      purchase,
      [
        {
          id: purchaseId,
          householdId: actor.householdId,
          itemId: row.itemId,
          purchasedAt: now,
          purchasedBy: actor.userId,
          createdAt: now,
          updatedAt: now,
        },
      ],
      now,
    );

    const stocked = stockInTx(tx, actor.householdId, row, new Date(), now);
    return { shoppingItemId, purchaseId, ...stocked };
  });
  if (undo) recentCheckOffs.set(shoppingItemId, { undo, at: Date.now() });
  return undo;
}

/** Nimmt ein Abhaken zurück: Eintrag wieder offen, Kauf gelöscht, Vorrat wie vorher. */
export function undoCheckOff(undo: CheckOffUndo): void {
  recentCheckOffs.delete(undo.shoppingItemId);
  db.transaction((tx) => {
    const now = new Date().toISOString();
    updateWithOutbox(
      tx,
      shoppingItem,
      undo.shoppingItemId,
      { state: 'open', doneAt: null, doneBy: null },
      now,
    );
    updateWithOutbox(tx, purchase, undo.purchaseId, { deletedAt: now }, now);
    if (undo.pantry.kind === 'update') {
      updateWithOutbox(
        tx,
        pantryItem,
        undo.pantryItemId,
        undo.previousBestBefore === undefined
          ? { status: undo.pantry.previousStatus }
          : { status: undo.pantry.previousStatus, bestBefore: undo.previousBestBefore },
        now,
      );
    } else if (undo.pantry.kind === 'create') {
      updateWithOutbox(tx, pantryItem, undo.pantryItemId, { deletedAt: now }, now);
    }
  });
}

/**
 * Tipp auf einen Eintrag in „Zuletzt gekauft“: gerade erst hier abgehakt → Abhaken ganz
 * zurücknehmen; sonst wieder auf die Liste setzen (der Kauf bleibt protokolliert).
 */
export function tapRecentlyBought(actor: Actor, shoppingItemId: string, itemId: string): void {
  const recent = recentCheckOffs.get(shoppingItemId);
  if (recentTapAction(recent?.at ?? null, Date.now()) === 'undo' && recent) {
    undoCheckOff(recent.undo);
  } else {
    recentCheckOffs.delete(shoppingItemId);
    addItemToList(actor, itemId, null);
  }
}

// ---------------------------------------------------------------------------
// Kategorie-Reihenfolge
// ---------------------------------------------------------------------------

/** Speichert eine neue Reihenfolge (nur die geänderten Kategorien, siehe domain `moveCategory`). */
export function saveCategoryOrder(changes: { id: string; sortOrder: number }[]): void {
  if (changes.length === 0) return;
  db.transaction((tx) => {
    const now = new Date().toISOString();
    for (const change of changes) {
      updateWithOutbox(tx, category, change.id, { sortOrder: change.sortOrder }, now);
    }
  });
}

// ---------------------------------------------------------------------------
// Menge / Spezifikation
// ---------------------------------------------------------------------------

/** Was der Mengen-Dialog über einen Listeneintrag wissen muss. */
export type QuantityContext = {
  shoppingItemId: string;
  itemId: string;
  itemName: string;
  categoryId: string | null;
  categoryName: string | null;
  note: string | null;
};

export function getQuantityContext(shoppingItemId: string): QuantityContext | null {
  const [row] = db
    .select({
      itemId: shoppingItem.itemId,
      itemName: item.name,
      categoryId: item.categoryId,
      categoryName: category.name,
      note: shoppingItem.note,
    })
    .from(shoppingItem)
    .innerJoin(item, eq(item.id, shoppingItem.itemId))
    .leftJoin(category, eq(category.id, item.categoryId))
    .where(eq(shoppingItem.id, shoppingItemId))
    .all();
  return row ? { shoppingItemId, ...row } : null;
}

/** Name und Kategorie eines Katalogartikels – für den Mengen-Dialog vor dem Hinzufügen. */
export function getItemContext(
  itemId: string,
): { itemId: string; itemName: string; categoryName: string | null } | null {
  const [row] = db
    .select({ itemName: item.name, categoryName: category.name })
    .from(item)
    .leftJoin(category, eq(category.id, item.categoryId))
    .where(eq(item.id, itemId))
    .all();
  return row ? { itemId, ...row } : null;
}

/** Setzt die Spezifikation eines Listeneintrags (z. B. „500 g“). */
export function setShoppingNote(shoppingItemId: string, note: string | null): void {
  db.transaction((tx) => {
    updateWithOutbox(tx, shoppingItem, shoppingItemId, { note }, new Date().toISOString());
  });
}

// ---------------------------------------------------------------------------
// Bearbeiten: Kategorie ändern, von der Liste nehmen (B1, B8)
// ---------------------------------------------------------------------------

/** Ändert die Kategorie eines Artikels (null = „Sonstiges“); gilt auch für künftige Einträge. */
export function setItemCategory(itemId: string, categoryId: string | null): void {
  db.transaction((tx) => {
    updateWithOutbox(tx, item, itemId, { categoryId }, new Date().toISOString());
  });
}

/**
 * Nimmt einen offenen Eintrag von der Liste – nicht löschen, sondern `state = 'removed'`
 * (synchronisierte Tabelle). Kein Kauf, der Vorrat bleibt unverändert. true = entfernt.
 */
export function removeFromList(shoppingItemId: string): boolean {
  return db.transaction((tx) => {
    const [row] = tx
      .select({ state: shoppingItem.state })
      .from(shoppingItem)
      .where(eq(shoppingItem.id, shoppingItemId))
      .all();
    if (row?.state !== 'open') return false;
    updateWithOutbox(
      tx,
      shoppingItem,
      shoppingItemId,
      { state: 'removed' },
      new Date().toISOString(),
    );
    return true;
  });
}

/** Rückgängig für `removeFromList`: der Eintrag ist wieder offen (Spezifikation bleibt erhalten). */
export function restoreToList(shoppingItemId: string): void {
  db.transaction((tx) => {
    const [row] = tx
      .select({ state: shoppingItem.state })
      .from(shoppingItem)
      .where(eq(shoppingItem.id, shoppingItemId))
      .all();
    if (row?.state !== 'removed') return;
    updateWithOutbox(tx, shoppingItem, shoppingItemId, { state: 'open' }, new Date().toISOString());
  });
}
