/**
 * Geschäftsregeln für den Vorrat (Epic C) als reine Funktionen – ohne Datenbank, mit Jest testbar.
 */
import {
  groupEntries,
  type GroupInfo,
  type ListSection,
  type PantryStatus,
  type ShoppingSource,
  type ShoppingState,
} from './shopping';

// ---------------------------------------------------------------------------
// Status (C2)
// ---------------------------------------------------------------------------

/** Ein Tipp auf den Status-Chip: da → knapp → leer → da. */
export function nextPantryStatus(status: PantryStatus): PantryStatus {
  if (status === 'available') return 'low';
  if (status === 'low') return 'empty';
  return 'available';
}

// ---------------------------------------------------------------------------
// Übersicht (C1)
// ---------------------------------------------------------------------------

export type PantryEntry = {
  id: string;
  itemName: string;
  status: PantryStatus;
  bestBefore: string | null;
  locationId: string | null;
};

/**
 * Gruppiert Vorratseinträge nach Lagerort (Reihenfolge der Lagerorte), innerhalb alphabetisch.
 * Einträge ohne (bekannten) Lagerort landen am Ende unter `noLocationTitle`.
 */
export function groupByLocation<T extends PantryEntry>(
  entries: T[],
  locations: GroupInfo[],
  noLocationTitle: string,
): ListSection<T>[] {
  return groupEntries(entries, (e) => e.locationId, locations, noLocationTitle);
}

/** MHD (`JJJJ-MM-TT`) für die Anzeige: „16.12.“ im laufenden Jahr, sonst „16.12.27“. */
export function formatBestBefore(bestBefore: string, today: Date): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(bestBefore);
  if (!match) return bestBefore;
  const [, year, month, day] = match;
  const short = `${day}.${month}.`;
  return Number(year) === today.getFullYear() ? short : `${short}${year.slice(2)}`;
}

// ---------------------------------------------------------------------------
// Zum Vorrat hinzufügen (C6)
// ---------------------------------------------------------------------------

/** Was beim Hinzufügen zum Vorrat passiert. Der Status startet (bzw. landet) bei „da“. */
export type PantryAddDecision =
  | { kind: 'create' }
  | { kind: 'revive' }
  | { kind: 'restock'; previousStatus: PantryStatus }
  | { kind: 'alreadyAvailable' };

/**
 * Neu anlegen, einen gelöschten Eintrag (gleiche deterministische ID) wiederbeleben,
 * einen knappen/leeren Eintrag auf „da“ setzen – oder nichts tun, weil er schon da ist.
 */
export function decidePantryAdd(
  existing: { status: PantryStatus; deletedAt: string | null } | null,
): PantryAddDecision {
  if (!existing) return { kind: 'create' };
  if (existing.deletedAt) return { kind: 'revive' };
  if (existing.status === 'available') return { kind: 'alreadyAvailable' };
  return { kind: 'restock', previousStatus: existing.status };
}

// ---------------------------------------------------------------------------
// Vorrat → Liste (C3)
// ---------------------------------------------------------------------------

/** Die Felder eines Listeneintrags, die der Vorrat ändern kann – zum exakten Zurücksetzen. */
export type ShoppingSnapshot = {
  state: ShoppingState;
  source: ShoppingSource;
  note: string | null;
  recipeId: string | null;
  addedBy: string | null;
  doneAt: string | null;
  doneBy: string | null;
  deletedAt: string | null;
};

/** Was eine Statusänderung im Vorrat mit der Einkaufsliste macht. */
export type ListEffect =
  | { kind: 'none' }
  /** Auf die Liste setzen (Quelle „Vorrat“): neu anlegen (`previous` null) oder wieder öffnen. */
  | { kind: 'add'; previous: ShoppingSnapshot | null }
  /** Den automatisch angelegten, noch offenen Eintrag wieder entfernen. */
  | { kind: 'remove' };

function isOpen(shopping: ShoppingSnapshot | null): shopping is ShoppingSnapshot {
  return shopping !== null && shopping.deletedAt === null && shopping.state === 'open';
}

/**
 * C3: Knapp oder leer → auf die Liste, sofern der Artikel automatisch nachgekauft wird und noch
 * nicht offen draufsteht. Wieder da → einen vom Vorrat angelegten, offenen Eintrag entfernen;
 * von Hand oder aus Rezepten angelegte Einträge bleiben.
 */
export function listEffectOfPantryStatus(
  newStatus: PantryStatus,
  item: { autoAddToList: boolean; trackInPantry: boolean },
  shopping: ShoppingSnapshot | null,
): ListEffect {
  if (!item.trackInPantry) return { kind: 'none' };
  if (newStatus === 'available') {
    return isOpen(shopping) && shopping.source === 'pantry' ? { kind: 'remove' } : { kind: 'none' };
  }
  if (!item.autoAddToList || isOpen(shopping)) return { kind: 'none' };
  return { kind: 'add', previous: shopping };
}
