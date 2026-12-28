/**
 * Sync-Engine: Outbox zum Server schieben (Push) und Änderungen abholen (Pull).
 * Ohne Realtime – ausgelöst wird von außen (SyncProvider). Konzept: docs/architektur.md, 3.2.
 */
import { and, asc, eq, getTableColumns, inArray, isNull } from 'drizzle-orm';
import type { AnySQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';

import { db, type Transaction } from '@/db/client';
import { pendingFor } from '@/db/outbox';
import { outbox, syncedTables, type SyncedTableName } from '@/db/schema';
import { de } from '@/lib/de';
import { supabase } from '@/lib/supabase';

import {
  PULL_PAGE_SIZE,
  PUSH_BATCH_SIZE,
  advanceCursor,
  buildIdMap,
  buildPushPatches,
  fromServerRow,
  mergePending,
  pullSince,
  rewriteEntry,
  splitPushResult,
  type PushResponse,
} from './logic';

/**
 * Reihenfolge beim Pull: erst die Tabellen, auf die andere verweisen. Lokal gibt es zwar keine
 * Fremdschlüssel, aber so zeigt die Oberfläche nie einen Listeneintrag ohne seinen Artikel.
 */
export const PULL_ORDER: SyncedTableName[] = [
  'category',
  'storage_location',
  'item',
  'recipe',
  'pantry_item',
  'shopping_item',
  'receipt',
  'purchase',
  'recipe_ingredient',
  'recipe_step',
  'meal_plan_entry',
  'household_profile',
];

type ServerRow = Record<string, unknown> & { id: string; updated_at: string };

function client() {
  if (!supabase) throw new Error(de.config.missingSupabase);
  return supabase;
}

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------

/**
 * Schiebt die Outbox des Haushalts in Paketen zum Server. Netzfehler und vorübergehende Fehler des
 * Servers (Deadlock, Überlast) lassen sie unverändert – der nächste Versuch sendet sie erneut.
 * Änderungen eines anderen Haushalts bleiben liegen, bis dort wieder jemand angemeldet ist.
 * Gibt zurück, ob der Server Artikel umgeleitet hat – dann muss alles neu abgeholt werden.
 */
export async function push(householdId: string): Promise<boolean> {
  let redirected = false;
  for (;;) {
    const entries = db
      .select({
        id: outbox.id,
        tableName: outbox.tableName,
        rowId: outbox.rowId,
        fields: outbox.fields,
      })
      .from(outbox)
      .where(pendingFor(householdId))
      .orderBy(asc(outbox.id))
      .limit(PUSH_BATCH_SIZE)
      .all();
    if (entries.length === 0) return redirected;

    const { data, error } = await client().rpc('sync_push', {
      patches: buildPushPatches(entries),
    });
    if (error) throw error;

    const response = data as PushResponse;
    const { acceptedIds, rejected } = splitPushResult(entries, response);
    const idMap = buildIdMap(entries, response.redirects);
    const finalRejected = db.transaction((tx) => {
      if (acceptedIds.length > 0) tx.delete(outbox).where(inArray(outbox.id, acceptedIds)).run();
      // Patches, die auf einen umgeleiteten Artikel zeigten, sind nach dem Umschreiben wieder gültig.
      const rewritten = idMap.size > 0 ? applyRedirects(tx, idMap) : new Set<number>();
      const stillRejected = rejected.filter((r) => !rewritten.has(r.id));
      for (const r of stillRejected) {
        tx.update(outbox).set({ error: r.error }).where(eq(outbox.id, r.id)).run();
      }
      return stillRejected;
    });
    if (finalRejected.length > 0) console.warn('Sync: Patches abgelehnt', finalRejected);
    if (idMap.size > 0) {
      redirected = true;
      continue; // umgeschriebene Patches gleich erneut senden
    }
    if (entries.length < PUSH_BATCH_SIZE) return redirected;
  }
}

/**
 * ID-Umleitung (docs/architektur.md, 3.3): Der Server kennt den Artikel schon unter einer anderen
 * ID. Lokale Zeilen und noch ausstehende Patches werden auf die neuen IDs umgeschrieben.
 * Gibt die IDs der umgeschriebenen Outbox-Einträge zurück.
 */
function applyRedirects(tx: Transaction, idMap: Map<string, string>): Set<number> {
  for (const [from, to] of idMap) {
    for (const table of Object.values(syncedTables) as SQLiteTable[]) {
      const columns = getTableColumns(table) as Record<string, AnySQLiteColumn>;
      const target = tx.select({ id: columns.id }).from(table).where(eq(columns.id, to)).get();
      if (target) {
        // Die Zeile gibt es lokal schon (vom Pull). Die alte war nie auf dem Server –
        // lokal entfernen ist hier also kein „hartes Löschen“ synchronisierter Daten.
        tx.delete(table).where(eq(columns.id, from)).run();
      } else {
        tx.update(table)
          .set({ id: to } as never)
          .where(eq(columns.id, from))
          .run();
      }
    }
  }
  // Verweise erst danach: Ist der Eintrag des anderen Geräts schon da, musste der eigene oben weg –
  // sonst stünden kurz zwei Einträge für denselben Artikel in der Tabelle (UNIQUE-Fehler).
  for (const [from, to] of idMap) {
    for (const table of Object.values(syncedTables) as SQLiteTable[]) {
      const columns = getTableColumns(table) as Record<string, AnySQLiteColumn>;
      if (!columns.itemId) continue;
      tx.update(table)
        .set({ itemId: to } as never)
        .where(eq(columns.itemId, from))
        .run();
    }
  }

  const rewritten = new Set<number>();
  const pending = tx
    .select({
      id: outbox.id,
      tableName: outbox.tableName,
      rowId: outbox.rowId,
      fields: outbox.fields,
    })
    .from(outbox)
    .where(isNull(outbox.error))
    .all();
  for (const entry of pending) {
    const changed = rewriteEntry(entry, idMap);
    if (!changed) continue;
    tx.update(outbox)
      .set({ rowId: changed.rowId, fields: changed.fields })
      .where(eq(outbox.id, entry.id))
      .run();
    rewritten.add(entry.id);
  }
  return rewritten;
}

// ---------------------------------------------------------------------------
// Pull
// ---------------------------------------------------------------------------

/**
 * Tabellen, die später Spalten bekommen haben. Ein Gerät mit älterer App hat deren Zeilen ohne die
 * neuen Spalten gespeichert und den Cursor schon weitergesetzt – ein neuer Schlüssel holt sie nach
 * dem App-Update einmal komplett neu.
 */
const CURSOR_SUFFIX: Record<string, string> = { purchase: '.v3' };

const cursorKey = (householdId: string, table: string) =>
  `kuechenzettel.syncCursor.${householdId}.${table}${CURSOR_SUFFIX[table] ?? ''}`;

/** Holt alle Tabellen des Haushalts ab ihrem Cursor (beim ersten Mal komplett). */
export async function pull(householdId: string): Promise<void> {
  for (const name of PULL_ORDER) {
    await pullTable(householdId, name);
  }
}

async function pullTable(householdId: string, name: SyncedTableName): Promise<void> {
  let cursor = localStorage.getItem(cursorKey(householdId, name));
  const since = pullSince(cursor);
  let last: ServerRow | null = null;

  for (;;) {
    let query = client()
      .from(name)
      .select('*')
      .eq('household_id', householdId)
      .order('updated_at')
      .order('id')
      .limit(PULL_PAGE_SIZE);
    if (last) {
      // Weitere Seiten: alles nach der letzten Zeile (Zeitstempel, bei Gleichstand id).
      const at = `"${last.updated_at}"`;
      query = query.or(`updated_at.gt.${at},and(updated_at.eq.${at},id.gt.${last.id})`);
    } else if (since) {
      query = query.gte('updated_at', since);
    }

    const { data, error } = await query;
    if (error) throw error;
    const rows = (data ?? []) as ServerRow[];

    applyServerRows(name, rows);
    cursor = advanceCursor(cursor, rows);
    if (cursor) localStorage.setItem(cursorKey(householdId, name), cursor);

    if (rows.length < PULL_PAGE_SIZE) return;
    last = rows[rows.length - 1];
  }
}

/**
 * Spielt Serverzeilen lokal ein – in einer Transaktion. Noch nicht gesendete eigene Patches
 * werden darübergelegt. Eine Zeile, die lokal nicht passt (derselbe Artikelname unter anderer ID,
 * solange der eigene Artikel noch nicht gesendet ist), wird übersprungen statt den ganzen Pull zu
 * blockieren. Beim nächsten Push leitet der Server um, danach wird alles neu abgeholt.
 */
function applyServerRows(name: SyncedTableName, rows: ServerRow[]): void {
  if (rows.length === 0) return;
  const table = syncedTables[name];
  const idColumn = getTableColumns(table).id;

  db.transaction((tx) => {
    for (const row of rows) {
      const pending = tx
        .select({ fields: outbox.fields })
        .from(outbox)
        .where(and(eq(outbox.tableName, name), eq(outbox.rowId, row.id), isNull(outbox.error)))
        .orderBy(asc(outbox.id))
        .all()
        .map((p) => p.fields);
      const local = fromServerRow(table, mergePending(row, pending));
      try {
        // Drizzle kann den Zeilentyp einer generischen Tabelle nicht genauer prüfen.
        tx.insert(table)
          .values(local as never)
          .onConflictDoUpdate({ target: idColumn, set: local as never })
          .run();
      } catch (e) {
        // SQLite bricht nur diese eine Anweisung ab; die Transaktion läuft weiter.
        console.warn(`Sync: Zeile ${name}/${row.id} nicht übernommen`, e);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Ablauf
// ---------------------------------------------------------------------------

/** Läufe hintereinander statt gleichzeitig – sonst könnte dieselbe Outbox doppelt gesendet werden. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Stellt einen Abgleich in die Warteschlange.
 * `push`: nur Outbox senden (nach lokalen Änderungen). `full`: senden, dann abholen.
 */
export function enqueueSync(householdId: string, mode: 'push' | 'full'): Promise<void> {
  const run = queue.then(async () => {
    const redirected = await push(householdId);
    // Nach einer Umleitung fehlen lokal übersprungene Zeilen – Cursor vergessen, alles neu holen.
    if (redirected) resetCursors(householdId);
    if (mode === 'full' || redirected) await pull(householdId);
  });
  queue = run.catch(() => undefined);
  return run;
}

/** Vergisst die Cursor eines Haushalts – der nächste Pull holt alles neu. */
export function resetCursors(householdId: string): void {
  for (const name of PULL_ORDER) localStorage.removeItem(cursorKey(householdId, name));
}
