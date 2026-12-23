import { and, count, eq, isNotNull, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { db } from './client';
import { ownedBy, pendingFor } from './outbox';
import { category, item, outbox, storageLocation } from './schema';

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

/** Stand der Outbox: wartende und vom Server abgelehnte Änderungen dieses Haushalts und Geräts. */
export function useOutboxCounts(householdId: string) {
  const pending = useLiveQuery(
    db.select({ value: count() }).from(outbox).where(pendingFor(householdId)),
    [householdId],
  );
  const rejected = useLiveQuery(
    db
      .select({ value: count() })
      .from(outbox)
      .where(and(ownedBy(householdId), isNotNull(outbox.error))),
    [householdId],
  );
  return { pending: pending.data[0]?.value ?? 0, rejected: rejected.data[0]?.value ?? 0 };
}
