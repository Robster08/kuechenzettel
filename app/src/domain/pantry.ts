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
import { normalizeItemName } from './names';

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

/** Reihenfolge bei Gruppierung nach Status: was fehlt, zuerst. */
export const STATUS_ORDER: PantryStatus[] = ['empty', 'low', 'available'];

/** Gruppiert nach Status (leer, knapp, da), innerhalb alphabetisch. */
export function groupByStatus<T extends PantryEntry>(
  entries: T[],
  titles: Record<PantryStatus, string>,
): ListSection<T>[] {
  const groups = STATUS_ORDER.map((status, i) => ({
    id: status,
    name: titles[status],
    sortOrder: i,
  }));
  return groupEntries(entries, (e) => e.status, groups, '');
}

/**
 * Was der Vorrat ohne Suche zeigt: Aufgebrauchtes, das nicht nachgekauft wird (C3), fällt weg.
 * Der Eintrag bleibt gespeichert – die Suche findet ihn, und der nächste Kauf bringt ihn zurück.
 */
export function visiblePantry<T extends { status: PantryStatus; autoAddToList: boolean }>(
  entries: T[],
): T[] {
  return entries.filter((e) => e.status !== 'empty' || e.autoAddToList);
}

/** Filter über dem Vorrat (C1): Name enthält den Suchtext (ohne Groß-/Kleinschreibung, Umlaute egal). */
export function filterPantry<T extends PantryEntry>(entries: T[], query: string): T[] {
  const q = normalizeItemName(query);
  if (!q) return entries;
  return entries.filter((e) => normalizeItemName(e.itemName).includes(q));
}

// ---------------------------------------------------------------------------
// Läuft bald ab (C4)
// ---------------------------------------------------------------------------

/** Ganze Tage von heute bis zum MHD (negativ = abgelaufen), unabhängig von der Uhrzeit. */
export function daysUntil(bestBefore: string, today: Date): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(bestBefore);
  if (!match) return null;
  const due = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((due - now) / 86_400_000);
}

export type ExpiryState = 'expired' | 'soon' | null;

/** Abgelaufen (MHD vor heute) oder bald (heute bis `thresholdDays` Tage)? */
export function expiryState(
  bestBefore: string | null,
  today: Date,
  thresholdDays: number,
): ExpiryState {
  const days = bestBefore ? daysUntil(bestBefore, today) : null;
  if (days === null) return null;
  if (days < 0) return 'expired';
  return days <= thresholdDays ? 'soon' : null;
}

/**
 * Ablauf-Hinweis eines Vorratseintrags. Leere Einträge haben keinen: Was nicht mehr da ist, kann
 * nicht ablaufen – das MHD bleibt aber gespeichert, damit Rückgängig es wieder zeigt.
 */
export function entryExpiry(
  entry: Pick<PantryEntry, 'status' | 'bestBefore'>,
  today: Date,
  thresholdDays: number,
): ExpiryState {
  return entry.status === 'empty' ? null : expiryState(entry.bestBefore, today, thresholdDays);
}

/** Übersicht „Läuft bald ab“: abgelaufene und bald ablaufende Einträge, frühestes MHD zuerst. */
export function expiringEntries<T extends PantryEntry>(
  entries: T[],
  today: Date,
  thresholdDays: number,
): T[] {
  return entries
    .filter((e) => entryExpiry(e, today, thresholdDays) !== null)
    .sort(
      (a, b) =>
        (a.bestBefore ?? '').localeCompare(b.bestBefore ?? '') ||
        a.itemName.localeCompare(b.itemName, 'de'),
    );
}

/** Kennzahlen über dem Vorrat (docs/redesign.md, E7). */
export type PantryCounts = {
  /** Alle geführten Einträge. */
  tracked: number;
  /** Noch da und abgelaufen oder läuft innerhalb der Warnfrist ab. */
  expiring: number;
  /** Knapp oder leer – was nachgekauft werden sollte. */
  short: number;
};

/** Welche Kennzahl die Liste filtert; `tracked` zeigt alles. */
export type PantryFilter = keyof PantryCounts;

/** Die Einträge hinter einer Kennzahl – so passen Zahl und gefilterte Liste immer zusammen. */
export function entriesOfCount<T extends PantryEntry>(
  entries: T[],
  filter: PantryFilter,
  today: Date,
  thresholdDays: number,
): T[] {
  if (filter === 'expiring') {
    return entries.filter((e) => entryExpiry(e, today, thresholdDays) !== null);
  }
  if (filter === 'short') return entries.filter((e) => e.status !== 'available');
  return entries;
}

export function pantryCounts(
  entries: PantryEntry[],
  today: Date,
  thresholdDays: number,
): PantryCounts {
  const count = (filter: PantryFilter) =>
    entriesOfCount(entries, filter, today, thresholdDays).length;
  return { tracked: count('tracked'), expiring: count('expiring'), short: count('short') };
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
// MHD eingeben (C4)
// ---------------------------------------------------------------------------

/** Datum als `JJJJ-MM-TT` (lokale Zeit, wie die DB-Spalte `date`). */
export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export type BestBeforePreset = 'days3' | 'week1' | 'month1';
export const BEST_BEFORE_PRESETS: BestBeforePreset[] = ['days3', 'week1', 'month1'];

/** Schnellwahl: +3 Tage, +1 Woche, +1 Monat (am Monatsende auf den letzten Tag gekürzt). */
export function bestBeforeFromPreset(preset: BestBeforePreset, today: Date): string {
  const y = today.getFullYear();
  const m = today.getMonth();
  const d = today.getDate();
  if (preset === 'days3') return toIsoDate(new Date(y, m, d + 3));
  if (preset === 'week1') return toIsoDate(new Date(y, m, d + 7));
  const lastDayNextMonth = new Date(y, m + 2, 0).getDate();
  return toIsoDate(new Date(y, m + 1, Math.min(d, lastDayNextMonth)));
}

/**
 * Eingetipptes MHD: „16.12.“, „16.12“, „16.12.27“ oder „16.12.2027“ → `JJJJ-MM-TT`, sonst null.
 * Ohne Jahr gilt das laufende Jahr – liegt das Datum dann über 30 Tage zurück, das nächste
 * (im Dezember „5.1.“ eingeben meint Januar).
 */
export function parseBestBefore(input: string, today: Date): string | null {
  const match = /^\s*(\d{1,2})\.(\d{1,2})\.?(\d{2}|\d{4})?\s*$/.exec(input);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  let year = match[3] ? Number(match[3]) : today.getFullYear();
  if (year < 100) year += 2000;
  const date = new Date(year, month - 1, day);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  if (!match[3]) {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30);
    if (date < start) date.setFullYear(year + 1);
  }
  return toIsoDate(date);
}

/** MHD für das Eingabefeld: „16.12.27“ (immer mit Jahr, damit es eindeutig bleibt). */
export function bestBeforeInputText(bestBefore: string | null): string {
  const match = bestBefore ? /^(\d{4})-(\d{2})-(\d{2})/.exec(bestBefore) : null;
  return match ? `${match[3]}.${match[2]}.${match[1].slice(2)}` : '';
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

// ---------------------------------------------------------------------------
// Lagerorte verwalten (C5)
// ---------------------------------------------------------------------------

export type LocationNameProblem = 'empty' | 'duplicate';

/**
 * Prüft einen Lagerort-Namen: nicht leer, und kein anderer Lagerort heißt schon so
 * (ohne Groß-/Kleinschreibung). `exceptId` ist der Lagerort, der gerade umbenannt wird.
 */
export function checkLocationName(
  name: string,
  existing: { id: string; name: string }[],
  exceptId: string | null = null,
): LocationNameProblem | null {
  const wanted = normalizeItemName(name);
  if (!wanted) return 'empty';
  const taken = existing.some((l) => l.id !== exceptId && normalizeItemName(l.name) === wanted);
  return taken ? 'duplicate' : null;
}

/** Neuer Lagerort kommt ans Ende: eins mehr als die höchste bisherige Position. */
export function nextSortOrder(existing: { sortOrder: number }[]): number {
  return existing.reduce((max, l) => Math.max(max, l.sortOrder + 1), 0);
}
