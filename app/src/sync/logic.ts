/**
 * Reine Hilfsfunktionen der Sync-Engine (ohne Netz und ohne Datenbank, daher gut testbar).
 * Konzept: docs/architektur.md, Abschnitt 3.2.
 */
import { getTableColumns, type Table } from 'drizzle-orm';

import { perItemId } from '@/domain/ids';
import { noteAfterAdd } from '@/domain/shopping';

/** Ein Outbox-Eintrag, wie ihn die Sync-Engine liest. */
export type OutboxEntry = {
  id: number;
  tableName: string;
  rowId: string;
  fields: Record<string, unknown>;
};

/** Ein Patch, wie ihn `sync_push` erwartet. */
export type PushPatch = { table: string; fields: Record<string, unknown> };

/**
 * Antwort von `sync_push`: abgelehnte Patches und Umleitungen (doppelt angelegter Artikel →
 * bestehender Artikel), jeweils mit Index in der gesendeten Liste.
 */
export type PushResponse = {
  rejected: { index: number; code: string; message: string }[];
  redirects?: PushRedirect[];
};

/** Der Artikel aus Patch `index` (ID `from`) gibt es auf dem Server schon unter der ID `to`. */
export type PushRedirect = { index: number; from: string; to: string };

/** So viele Patches gehen höchstens in einen Aufruf. */
export const PUSH_BATCH_SIZE = 200;

/** So viele Zeilen holt ein Pull je Seite. */
export const PULL_PAGE_SIZE = 1000;

/** Überlappung beim Pull: fängt Transaktionen ab, die mit etwas älterem Zeitstempel committen. */
export const PULL_OVERLAP_MS = 5000;

/**
 * Baut die Patches für einen Push. Die Reihenfolge bleibt die der Outbox (FIFO): Ein Artikel
 * wird vor dem Listeneintrag angelegt, der auf ihn verweist. Mehrere Patches derselben Zeile
 * werden bewusst nicht zusammengefasst – das könnte genau diese Reihenfolge verletzen.
 */
export function buildPushPatches(entries: OutboxEntry[]): PushPatch[] {
  return entries.map((entry) => ({
    table: entry.tableName,
    fields: { ...entry.fields, id: entry.rowId },
  }));
}

/**
 * Wertet die Antwort aus: angenommene Einträge dürfen aus der Outbox, abgelehnte bleiben
 * mit Fehlertext stehen (und werden nicht erneut gesendet).
 */
export function splitPushResult(
  entries: OutboxEntry[],
  response: PushResponse,
): { acceptedIds: number[]; rejected: { id: number; error: string }[] } {
  const rejectedByIndex = new Map(response.rejected.map((r) => [r.index, r]));
  const acceptedIds: number[] = [];
  const rejected: { id: number; error: string }[] = [];
  entries.forEach((entry, index) => {
    const r = rejectedByIndex.get(index);
    if (r) rejected.push({ id: entry.id, error: `${r.code}: ${r.message}` });
    else acceptedIds.push(entry.id);
  });
  return { acceptedIds, rejected };
}

/**
 * Legt ausstehende eigene Patches (älteste zuerst) über eine Zeile vom Server –
 * so springt die Oberfläche nach einem Pull nicht auf einen älteren Stand zurück.
 */
export function mergePending(
  serverRow: Record<string, unknown>,
  pendingFields: Record<string, unknown>[],
): Record<string, unknown> {
  return pendingFields.reduce<Record<string, unknown>>(
    (row, { note_append: addition, ...fields }) => ({
      ...row,
      ...fields,
      // Wie auf dem Server: an einen offenen Eintrag anhängen, sonst setzen.
      ...(addition === undefined
        ? {}
        : {
            note: noteAfterAdd(
              { state: row.state, note: (row.note as string | null) ?? null },
              addition as string | null,
            ),
          }),
    }),
    { ...serverRow },
  );
}

/**
 * Wandelt eine Zeile vom Server (Spaltennamen wie in Postgres) in eine lokale Zeile
 * (Drizzle-Schlüssel). Spalten, die es lokal nicht gibt, fallen weg.
 */
export function fromServerRow(table: Table, row: Record<string, unknown>): Record<string, unknown> {
  const local: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(getTableColumns(table))) {
    if (column.name in row) local[key] = row[column.name];
  }
  return local;
}

/**
 * Ab wann ein Pull fragt: Cursor minus Überlappung (null = alles holen).
 * Postgres liefert Mikrosekunden („…:18.209123+00:00“) – Date versteht nur Millisekunden.
 */
export function pullSince(cursor: string | null): string | null {
  if (!cursor) return null;
  const millis = Date.parse(cursor.replace(/(\.\d{3})\d+/, '$1'));
  if (Number.isNaN(millis)) return null;
  return new Date(millis - PULL_OVERLAP_MS).toISOString();
}

/** Neuer Cursor nach einer Seite: der größte `updated_at`-Wert (Zeilen kommen sortiert). */
export function advanceCursor(
  cursor: string | null,
  rows: { updated_at: string }[],
): string | null {
  if (rows.length === 0) return cursor;
  return rows[rows.length - 1].updated_at;
}

/**
 * Baut aus den Umleitungen eine Zuordnung alte ID → neue ID. Neben dem Artikel selbst ändern
 * sich auch die deterministischen IDs seines Listen- und Vorratseintrags (siehe domain/ids.ts).
 */
export function buildIdMap(
  entries: OutboxEntry[],
  redirects: PushRedirect[] | undefined,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const r of redirects ?? []) {
    const householdId = String(entries[r.index]?.fields.household_id);
    map.set(r.from, r.to);
    for (const kind of ['shopping_item', 'pantry_item'] as const) {
      map.set(perItemId(kind, householdId, r.from), perItemId(kind, householdId, r.to));
    }
  }
  return map;
}

/** Spalten, die auf einen umgeleiteten Artikel oder seine Einträge zeigen können. */
const REDIRECTABLE_FIELDS = ['id', 'item_id'];

/**
 * Schreibt einen Outbox-Eintrag auf die neuen IDs um.
 * Gibt `null` zurück, wenn der Eintrag nicht betroffen ist.
 *
 * Ein umgeleiteter Listeneintrag landet auf dem Eintrag des anderen Geräts; die Menge ergänzt der
 * Server (`note_append`). Eine leere `note` (Patches älterer App-Versionen) wird weggelassen, damit
 * sie dessen Menge nicht überschreibt.
 */
export function rewriteEntry(entry: OutboxEntry, map: Map<string, string>): OutboxEntry | null {
  const rowId = map.get(entry.rowId) ?? entry.rowId;
  let changed = rowId !== entry.rowId;
  const fields = { ...entry.fields };
  for (const key of REDIRECTABLE_FIELDS) {
    const value = fields[key];
    if (typeof value === 'string' && map.has(value)) {
      fields[key] = map.get(value);
      changed = true;
    }
  }
  if (!changed) return null;
  if (entry.tableName === 'shopping_item' && 'note' in fields && !fields.note) {
    delete fields.note;
  }
  return { ...entry, rowId, fields };
}
