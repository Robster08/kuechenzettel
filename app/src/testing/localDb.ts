/**
 * Gemeinsame Helfer für Tests auf der lokalen Datenbank (siehe expoSqlite.ts).
 */
import { asc, eq, getTableColumns, type InferSelectModel } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import { db } from '@/db/client';
import { migrations } from '@/db/migrations/migrations';
import { insertWithOutbox } from '@/db/outbox';
import { category, item, outbox, storageLocation, syncedTables } from '@/db/schema';
import { newId, perItemId } from '@/domain/ids';
import { normalizeItemName } from '@/domain/names';
import { mergePending } from '@/sync/logic';

export const HH = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const actor = { householdId: HH, userId: 'person-1' };

/** Ersatz für den localStorage von expo-sqlite. */
function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    clear: () => values.clear(),
  };
}

/** Einmal je Testdatei: Tabellen über die echten Migrationen anlegen. */
export async function setUpDb(): Promise<void> {
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage(),
    configurable: true,
  });
  await migrate(db, migrations);
}

/** Vor jedem Test: alles leeren. */
export function clearDb(): void {
  for (const table of Object.values(syncedTables)) db.delete(table).run();
  db.delete(outbox).run();
  localStorage.clear();
}

/** Eine Zeile über ihre ID; undefined, wenn es sie nicht gibt. */
export function rowOf<T extends (typeof syncedTables)[keyof typeof syncedTables]>(
  table: T,
  id: string,
): InferSelectModel<T> | undefined {
  return db
    .select()
    .from(table as SQLiteTable)
    .where(eq(table.id, id))
    .get() as InferSelectModel<T> | undefined;
}

export function rowsOf<T extends SQLiteTable>(table: T): InferSelectModel<T>[] {
  return db
    .select()
    .from(table as SQLiteTable)
    .all() as InferSelectModel<T>[];
}

export function outboxEntries() {
  return db.select().from(outbox).orderBy(asc(outbox.id)).all();
}

export const listId = (itemId: string) => perItemId('shopping_item', HH, itemId);
export const stockId = (itemId: string) => perItemId('pantry_item', HH, itemId);

/** Legt einen Katalogartikel an (mit Outbox, wie in der App) und gibt seine ID zurück. */
export function givenItem(
  name: string,
  fields: Partial<typeof item.$inferInsert> = {},
  id: string = newId(),
): string {
  const now = new Date().toISOString();
  const nameNormalized = normalizeItemName(name);
  const row = { id, householdId: HH, name, nameNormalized, createdAt: now, updatedAt: now };
  // Schalter ausdrücklich, wie die App sie beim Anlegen schreibt.
  const switches = { trackInPantry: true, autoAddToList: true };
  db.transaction((tx) => insertWithOutbox(tx, item, [{ ...row, ...switches, ...fields }], now));
  return id;
}

/** Legt eine Kategorie bzw. einen Lagerort an. */
export function givenGroup(
  table: typeof category | typeof storageLocation,
  name: string,
  sortOrder = 0,
): string {
  const now = new Date().toISOString();
  const id = newId();
  db.transaction((tx) =>
    insertWithOutbox(
      tx,
      table,
      [{ id, householdId: HH, name, sortOrder, createdAt: now, updatedAt: now }],
      now,
    ),
  );
  return id;
}

/** Vom Server gesetzt bzw. lokal nur vorläufig – kein Teil des Vergleichs. */
const NOT_COMPARED = new Set(['updated_at', 'updated_by']);

/**
 * Spielt die Outbox der Reihe nach in leere Tabellen ein, wie es der Server täte, und stellt sie
 * neben die lokalen Zeilen. Beide Seiten müssen gleich sein: Jede lokale Änderung steht auch in der
 * Outbox, sonst käme sie nie auf dem anderen Gerät an.
 */
export function outboxVersusDb(): { fromOutbox: unknown; local: unknown } {
  const replayed = new Map<string, Record<string, unknown>>();
  for (const entry of outboxEntries()) {
    const key = `${entry.tableName}/${entry.rowId}`;
    replayed.set(key, mergePending(replayed.get(key) ?? {}, [entry.fields]));
  }
  const fromOutbox: Record<string, Record<string, unknown>> = {};
  const local: Record<string, Record<string, unknown>> = {};
  for (const [name, table] of Object.entries(syncedTables)) {
    const columns = Object.entries(getTableColumns(table)).filter(
      ([, column]) => !NOT_COMPARED.has(column.name),
    );
    for (const row of rowsOf(table) as Record<string, unknown>[]) {
      local[`${name}/${String(row.id)}`] = Object.fromEntries(
        columns.map(([key, column]) => [column.name, row[key] ?? null]),
      );
    }
    for (const [key, fields] of replayed) {
      if (!key.startsWith(`${name}/`)) continue;
      fromOutbox[key] = Object.fromEntries(
        columns.map(([, column]) => [column.name, fields[column.name] ?? column.default ?? null]),
      );
    }
  }
  return { fromOutbox, local };
}
