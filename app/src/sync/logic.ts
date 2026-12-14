/**
 * Reine Hilfsfunktionen der Sync-Engine (ohne Netz und ohne Datenbank, daher gut testbar).
 * Konzept: docs/architektur.md, Abschnitt 3.2.
 */
import { getTableColumns, type Table } from 'drizzle-orm';

/** Ein Outbox-Eintrag, wie ihn die Sync-Engine liest. */
export type OutboxEntry = {
  id: number;
  tableName: string;
  rowId: string;
  fields: Record<string, unknown>;
};

/** Ein Patch, wie ihn `sync_push` erwartet. */
export type PushPatch = { table: string; fields: Record<string, unknown> };

/** Antwort von `sync_push`: nur die abgelehnten Patches, mit Index in der gesendeten Liste. */
export type PushResponse = { rejected: { index: number; code: string; message: string }[] };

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
  return pendingFields.reduce<Record<string, unknown>>((row, fields) => ({ ...row, ...fields }), {
    ...serverRow,
  });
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
