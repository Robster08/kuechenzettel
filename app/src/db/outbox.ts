import { eq, getTableColumns, getTableName } from 'drizzle-orm';
import type { AnySQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';

import type { Transaction } from './client';
import { outbox } from './schema';

/** Spalten, die der Server selbst setzt (Trigger) – gehören nicht in einen Patch. */
const SERVER_OWNED = new Set(['updated_at', 'updated_by']);

/** Höchstens so viele Zeilen je INSERT, damit SQLite nicht an die Grenze für Parameter stößt. */
const CHUNK_SIZE = 50;

/**
 * Macht aus einer Zeile (Drizzle-Schlüssel in camelCase) einen Patch mit den Spaltennamen
 * wie in Postgres (snake_case). Nicht gesetzte Felder (undefined) fehlen im Patch.
 */
export function toPatchFields(
  table: SQLiteTable,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(getTableColumns(table))) {
    const value = row[key];
    if (value === undefined || SERVER_OWNED.has(column.name)) continue;
    fields[column.name] = value;
  }
  return fields;
}

/**
 * Ändert eine Zeile lokal und schreibt einen Patch mit genau den geänderten Feldern in die Outbox.
 * Setzt lokal `updatedAt` – der Server vergibt beim Abgleich seinen eigenen Zeitstempel.
 */
export function updateWithOutbox<TTable extends SQLiteTable & { id: AnySQLiteColumn }>(
  tx: Transaction,
  table: TTable,
  id: string,
  changes: Partial<TTable['$inferInsert']>,
  clientTime: string,
): void {
  tx.update(table)
    .set({ ...changes, updatedAt: clientTime } as never)
    .where(eq(table.id, id))
    .run();
  tx.insert(outbox)
    .values({
      tableName: getTableName(table),
      rowId: id,
      fields: { id, ...toPatchFields(table, changes as Record<string, unknown>) },
      clientTime,
    })
    .run();
}

/**
 * Legt Zeilen lokal an und schreibt für jede einen Patch in die Outbox –
 * beides in der übergebenen Transaktion, also ganz oder gar nicht.
 */
export function insertWithOutbox<TTable extends SQLiteTable>(
  tx: Transaction,
  table: TTable,
  rows: TTable['$inferInsert'][],
  clientTime: string,
): void {
  const tableName = getTableName(table);
  for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
    const chunk = rows.slice(start, start + CHUNK_SIZE);
    // Drizzle kann den Zeilentyp einer generischen Tabelle nicht genauer prüfen.
    tx.insert(table)
      .values(chunk as never)
      .run();
    tx.insert(outbox)
      .values(
        chunk.map((row) => {
          const fields = toPatchFields(table, row as Record<string, unknown>);
          return { tableName, rowId: String(fields.id), fields, clientTime };
        }),
      )
      .run();
  }
}
