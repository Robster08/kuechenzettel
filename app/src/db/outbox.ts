import { and, eq, getTableColumns, getTableName, isNull, or } from 'drizzle-orm';
import type { AnySQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';

import type { Transaction } from './client';
import { outbox } from './schema';

/** Spalten, die der Server selbst setzt (Trigger) – gehören nicht in einen Patch. */
const SERVER_OWNED = new Set(['updated_at', 'updated_by']);

/**
 * Menge ergänzen statt überschreiben: Im Patch steht `note_append` statt `note`, der Server hängt
 * sie an einen offenen Eintrag an. So bleibt erhalten, was das andere Gerät gleichzeitig ergänzt.
 */
export type PatchOptions = { appendNote?: string | null };

function withAppend(
  fields: Record<string, unknown>,
  { appendNote }: PatchOptions,
): Record<string, unknown> {
  if (appendNote === undefined) return fields;
  const { note: _note, ...rest } = fields;
  return { ...rest, note_append: appendNote };
}

/** Noch zu sendende Einträge dieses Haushalts (nicht abgelehnt). */
export function pendingFor(householdId: string) {
  return and(ownedBy(householdId), isNull(outbox.error));
}

export function ownedBy(householdId: string) {
  return or(eq(outbox.householdId, householdId), isNull(outbox.householdId));
}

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
export function updateWithOutbox<
  TTable extends SQLiteTable & { id: AnySQLiteColumn; householdId: AnySQLiteColumn },
>(
  tx: Transaction,
  table: TTable,
  id: string,
  changes: Partial<TTable['$inferInsert']>,
  clientTime: string,
  options: PatchOptions = {},
): void {
  const row = tx
    .select({ householdId: table.householdId })
    .from(table as SQLiteTable)
    .where(eq(table.id, id))
    .get();
  tx.update(table)
    .set({ ...changes, updatedAt: clientTime } as never)
    .where(eq(table.id, id))
    .run();
  tx.insert(outbox)
    .values({
      householdId: (row?.householdId as string | undefined) ?? null,
      tableName: getTableName(table),
      rowId: id,
      fields: withAppend(
        { id, ...toPatchFields(table, changes as Record<string, unknown>) },
        options,
      ),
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
  options: PatchOptions = {},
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
          return {
            householdId: String(fields.household_id),
            tableName,
            rowId: String(fields.id),
            fields: withAppend(fields, options),
            clientTime,
          };
        }),
      )
      .run();
  }
}
