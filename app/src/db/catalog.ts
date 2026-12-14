import { and, count, eq, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { db } from './client';
import { category, item, storageLocation } from './schema';

function countActive(
  table: typeof item | typeof category | typeof storageLocation,
  householdId: string,
) {
  return db
    .select({ value: count() })
    .from(table)
    .where(and(eq(table.householdId, householdId), isNull(table.deletedAt)));
}

/**
 * Anzahl Artikel, Kategorien und Lagerorte im lokalen Katalog.
 * `useLiveQuery` liest aus SQLite und aktualisiert sich bei jeder Änderung der Tabelle selbst.
 */
export function useCatalogCounts(householdId: string) {
  const items = useLiveQuery(countActive(item, householdId), [householdId]);
  const categories = useLiveQuery(countActive(category, householdId), [householdId]);
  const locations = useLiveQuery(countActive(storageLocation, householdId), [householdId]);
  return {
    items: items.data[0]?.value ?? 0,
    categories: categories.data[0]?.value ?? 0,
    locations: locations.data[0]?.value ?? 0,
  };
}
