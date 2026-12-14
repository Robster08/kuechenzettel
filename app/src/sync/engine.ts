/**
 * Sync-Engine: Outbox zum Server schieben (Push) und Änderungen abholen (Pull).
 * Ohne Realtime – ausgelöst wird von außen (SyncProvider). Konzept: docs/architektur.md, 3.2.
 */
import { and, asc, eq, getTableColumns, inArray, isNull } from 'drizzle-orm';

import { db } from '@/db/client';
import { outbox, syncedTables, type SyncedTableName } from '@/db/schema';
import { de } from '@/lib/de';
import { supabase } from '@/lib/supabase';

import {
  PULL_PAGE_SIZE,
  PUSH_BATCH_SIZE,
  advanceCursor,
  buildPushPatches,
  fromServerRow,
  mergePending,
  pullSince,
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
  'purchase',
  'recipe_ingredient',
  'recipe_step',
];

type ServerRow = Record<string, unknown> & { id: string; updated_at: string };

function client() {
  if (!supabase) throw new Error(de.config.missingSupabase);
  return supabase;
}

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------

/** Schiebt die Outbox in Paketen zum Server. Netzfehler lassen die Outbox unverändert. */
export async function push(): Promise<void> {
  for (;;) {
    const entries = db
      .select({
        id: outbox.id,
        tableName: outbox.tableName,
        rowId: outbox.rowId,
        fields: outbox.fields,
      })
      .from(outbox)
      .where(isNull(outbox.error))
      .orderBy(asc(outbox.id))
      .limit(PUSH_BATCH_SIZE)
      .all();
    if (entries.length === 0) return;

    const { data, error } = await client().rpc('sync_push', {
      patches: buildPushPatches(entries),
    });
    if (error) throw error;

    const { acceptedIds, rejected } = splitPushResult(entries, data as PushResponse);
    db.transaction((tx) => {
      if (acceptedIds.length > 0) tx.delete(outbox).where(inArray(outbox.id, acceptedIds)).run();
      for (const r of rejected) {
        tx.update(outbox).set({ error: r.error }).where(eq(outbox.id, r.id)).run();
      }
    });
    if (rejected.length > 0) console.warn('Sync: Patches abgelehnt', rejected);
    if (entries.length < PUSH_BATCH_SIZE) return;
  }
}

// ---------------------------------------------------------------------------
// Pull
// ---------------------------------------------------------------------------

const cursorKey = (householdId: string, table: string) =>
  `kuechenzettel.syncCursor.${householdId}.${table}`;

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
 * werden darübergelegt. Eine Zeile, die lokal nicht passt (z. B. derselbe Artikelname unter
 * anderer ID, bis die ID-Umleitung kommt), wird übersprungen statt den ganzen Pull zu blockieren.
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
    await push();
    if (mode === 'full') await pull(householdId);
  });
  queue = run.catch(() => undefined);
  return run;
}

/** Vergisst die Cursor eines Haushalts – der nächste Pull holt alles neu. */
export function resetCursors(householdId: string): void {
  for (const name of PULL_ORDER) localStorage.removeItem(cursorKey(householdId, name));
}
