import { seedId } from './ids';
import { displayItemName, normalizeItemName } from './names';

/** Aufbau von src/db/startdata.json. */
export type StartData = {
  version: number;
  categories: { key: string; name: string }[];
  storageLocations: { key: string; name: string }[];
  /** Artikel in Gruppen mit gleicher Kategorie und gleichem Standard-Lagerort. */
  items: { category: string; location: string; trackInPantry?: boolean; names: string[] }[];
};

type SyncColumns = { householdId: string; createdAt: string; updatedAt: string };
export type SeedCategory = SyncColumns & { id: string; name: string; sortOrder: number };
export type SeedLocation = SeedCategory;
export type SeedItem = SyncColumns & {
  id: string;
  name: string;
  nameNormalized: string;
  categoryId: string;
  defaultLocationId: string;
  trackInPantry: boolean;
  autoAddToList: boolean;
};

export type SeedRows = {
  categories: SeedCategory[];
  storageLocations: SeedLocation[];
  items: SeedItem[];
};

/**
 * Baut aus den Startdaten die Zeilen für einen neuen Haushalt (reine Funktion, ohne Datenbank).
 * Reihenfolge in der Datei = Sortierung (Kategorien in typischer Supermarkt-Reihenfolge).
 * Wirft bei unbekannten Schlüsseln oder doppelten Artikelnamen – das fällt so schon im Test auf.
 */
export function buildSeedRows(householdId: string, data: StartData, now: string): SeedRows {
  const sync = { householdId, createdAt: now, updatedAt: now };

  const categories = data.categories.map((c, index) => ({
    ...sync,
    id: seedId('category', householdId, c.key),
    name: c.name,
    sortOrder: index,
  }));
  const storageLocations = data.storageLocations.map((l, index) => ({
    ...sync,
    id: seedId('storage_location', householdId, l.key),
    name: l.name,
    sortOrder: index,
  }));

  const categoryKeys = new Set(data.categories.map((c) => c.key));
  const locationKeys = new Set(data.storageLocations.map((l) => l.key));
  const seen = new Set<string>();
  const items: SeedItem[] = [];

  for (const group of data.items) {
    if (!categoryKeys.has(group.category)) {
      throw new Error(`Startdaten: unbekannte Kategorie „${group.category}“`);
    }
    if (!locationKeys.has(group.location)) {
      throw new Error(`Startdaten: unbekannter Lagerort „${group.location}“`);
    }
    for (const rawName of group.names) {
      const name = displayItemName(rawName);
      const nameNormalized = normalizeItemName(name);
      if (seen.has(nameNormalized)) {
        throw new Error(`Startdaten: Artikel „${name}“ ist doppelt`);
      }
      seen.add(nameNormalized);
      const trackInPantry = group.trackInPantry ?? true;
      items.push({
        ...sync,
        id: seedId('item', householdId, nameNormalized),
        name,
        nameNormalized,
        categoryId: seedId('category', householdId, group.category),
        defaultLocationId: seedId('storage_location', householdId, group.location),
        trackInPantry,
        // Was nicht im Vorrat geführt wird, kann auch nicht automatisch auf die Liste wandern.
        autoAddToList: trackInPantry,
      });
    }
  }

  return { categories, storageLocations, items };
}
