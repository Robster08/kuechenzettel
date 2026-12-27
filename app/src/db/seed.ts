import { eq } from 'drizzle-orm';

import { buildSeedRows, type StartData } from '@/domain/seed';
import { clearSeedPending, isSeedPending } from '@/lib/seedPending';

import { db } from './client';
import { insertWithOutbox } from './outbox';
import { category, item, storageLocation } from './schema';
import startData from './startdata.json';

/**
 * Spielt die Startdaten (Kategorien, Lagerorte, Artikel) für einen frisch angelegten Haushalt
 * in die lokale Datenbank ein – samt Outbox-Patches, damit der Sync sie später hochlädt.
 * Hat der Haushalt lokal schon Kategorien, passiert nichts. Gibt zurück, ob eingespielt wurde.
 */
export function seedHousehold(householdId: string): boolean {
  const rows = buildSeedRows(householdId, startData as StartData, new Date().toISOString());

  return db.transaction((tx) => {
    const existing = tx
      .select({ id: category.id })
      .from(category)
      .where(eq(category.householdId, householdId))
      .limit(1)
      .all();
    if (existing.length > 0) return false;

    const now = new Date().toISOString();
    insertWithOutbox(tx, category, rows.categories, now);
    insertWithOutbox(tx, storageLocation, rows.storageLocations, now);
    insertWithOutbox(tx, item, rows.items, now);
    return true;
  });
}

/** Spielt die Startdaten ein, falls für diesen Haushalt noch ausstehend. */
export function seedIfPending(householdId: string): void {
  if (!isSeedPending(householdId)) return;
  seedHousehold(householdId);
  clearSeedPending(householdId);
}
