import { getTableName } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { useMemo, useSyncExternalStore } from 'react';

type Query<T> = { all(): T[] };

/**
 * Hält das Ergebnis einer Abfrage und liest neu, sobald sich eine der Tabellen ändert
 * (Schnittstelle von `useSyncExternalStore`: `subscribe` meldet Änderungen, `getSnapshot`
 * liefert den aktuellen Stand).
 */
function createRowsStore<T>(query: Query<T>, tables: SQLiteTable[]) {
  const names = new Set(tables.map((t) => getTableName(t)));
  let rows = query.all();
  return {
    subscribe(onChange: () => void) {
      // Neu lesen: Zwischen erstem Lesen und Abonnieren kann sich schon etwas geändert haben.
      rows = query.all();
      const subscription = addDatabaseChangeListener(({ tableName }) => {
        if (!names.has(tableName)) return;
        rows = query.all();
        onChange();
      });
      return () => subscription.remove();
    },
    getSnapshot: () => rows,
  };
}

/**
 * Wie Drizzles `useLiveQuery`, aber lädt neu, sobald sich *irgendeine* der angegebenen Tabellen
 * ändert. `useLiveQuery` hört nur auf die Haupttabelle (FROM) – bei Abfragen mit Joins (z. B.
 * Liste + Vorratsstatus) bliebe die Anzeige sonst stehen, wenn sich nur die gejointe Tabelle
 * ändert. Liest synchron, daher gibt es keinen Ladezustand.
 *
 * `key` (z. B. Haushalt- oder Rezept-Id): Ändert er sich, wird die Abfrage neu gebaut.
 */
export function useLiveRows<T>(query: Query<T>, tables: SQLiteTable[], key: string): T[] {
  // Abfrage und Tabellen hängen nur von `key` ab.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const store = useMemo(() => createRowsStore(query, tables), [key]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
