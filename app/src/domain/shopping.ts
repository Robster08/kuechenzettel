/**
 * Regeln der Einkaufsliste (reine Funktionen, ohne Datenbank).
 * Fachliche Grundlage: docs/produktanforderungen.md (B1–B4), docs/datenmodell.md (Abschnitt 4).
 */
import { normalizeItemName } from './names';

export type PantryStatus = 'available' | 'low' | 'empty';
export type ShoppingState = 'open' | 'done' | 'removed';
export type ShoppingSource = 'manual' | 'pantry' | 'recipe' | 'plan';

// ---------------------------------------------------------------------------
// Eingabe zerlegen: „Milch 2 l“ → Artikel „Milch“, Spezifikation „2 l“
// ---------------------------------------------------------------------------

export type ParsedInput = { name: string; note: string | null };

/**
 * Zerlegt die Schnell-Eingabe in Artikelname und Spezifikation.
 * 1. Beginnt die Eingabe mit einem bekannten Artikel (längster Treffer, ganze Wörter),
 *    ist der Rest die Spezifikation: „Rote Bete 500 g“ → „Rote Bete“ + „500 g“.
 * 2. Sonst beginnt die Spezifikation beim ersten Wort mit einer Ziffer: „Kokosmilch 2 Dosen“.
 * 3. Sonst ist alles der Name.
 */
export function parseQuickInput(
  input: string,
  knownNormalizedNames: Iterable<string>,
): ParsedInput {
  const words = input.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { name: '', note: null };

  const known = new Set(knownNormalizedNames);
  for (let count = words.length; count >= 1; count--) {
    if (known.has(normalizeItemName(words.slice(0, count).join(' ')))) {
      return split(words, count);
    }
  }

  const firstNumber = words.findIndex((word, index) => index > 0 && /\d/.test(word));
  return firstNumber > 0 ? split(words, firstNumber) : split(words, words.length);
}

function split(words: string[], nameWordCount: number): ParsedInput {
  const note = words.slice(nameWordCount).join(' ');
  return { name: words.slice(0, nameWordCount).join(' '), note: note.length > 0 ? note : null };
}

// ---------------------------------------------------------------------------
// Vorschläge beim Tippen
// ---------------------------------------------------------------------------

export type SearchableItem = {
  id: string;
  name: string;
  nameNormalized: string;
  /** Wie oft gekauft (Kauf-Log) – häufige Artikel stehen weiter oben. */
  purchaseCount: number;
};

/**
 * Sucht Artikel zur Eingabe. Rangfolge: exakt → Anfang → Wortanfang → enthalten → unscharf
 * (ein Tippfehler, ab 7 Zeichen zwei: „Tomte“ → „Tomaten“). Innerhalb einer Stufe nach
 * Kaufhäufigkeit, dann alphabetisch.
 */
export function searchItems<T extends SearchableItem>(query: string, items: T[], limit = 6): T[] {
  const q = normalizeItemName(query);
  if (q.length === 0) return [];

  const scored: { item: T; score: number }[] = [];
  for (const item of items) {
    const score = matchScore(q, item.nameNormalized);
    if (score !== null) scored.push({ item, score });
  }
  scored.sort(
    (a, b) =>
      a.score - b.score ||
      b.item.purchaseCount - a.item.purchaseCount ||
      a.item.name.localeCompare(b.item.name, 'de'),
  );
  return scored.slice(0, limit).map((s) => s.item);
}

function matchScore(query: string, name: string): number | null {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.split(/[\s-]/).some((word) => word.startsWith(query))) return 2;
  if (name.includes(query)) return 3;
  if (query.length >= 4) {
    const allowed = query.length >= 7 ? 2 : 1;
    // Mit dem Anfang des Namens in ähnlicher Länge vergleichen (Tippfehler, fehlender Buchstabe).
    for (let length = query.length - 1; length <= query.length + 1; length++) {
      if (length > name.length) break;
      if (editDistance(query, name.slice(0, length)) <= allowed) return 4;
    }
  }
  return null;
}

/** Levenshtein-Abstand mit Vertauschung benachbarter Zeichen (Damerau, eingeschränkt). */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

// ---------------------------------------------------------------------------
// Hinzufügen
// ---------------------------------------------------------------------------

/**
 * Hängt eine Spezifikation an („200 g“ + „Lasagne“ → „200 g; Lasagne“). Teile, die schon dastehen,
 * kommen nicht doppelt dazu. Dieselbe Regel gilt auf dem Server (`resolve_note_append`).
 */
export function appendNote(existing: string | null, addition: string | null): string | null {
  if (!addition) return existing;
  if (!existing) return addition;
  const parts = existing.split(';').map((p) => p.trim());
  let merged = existing;
  for (const part of addition.split(';').map((p) => p.trim())) {
    if (part === '' || parts.includes(part)) continue;
    parts.push(part);
    merged += `; ${part}`;
  }
  return merged;
}

/** Spezifikation nach dem Hinzufügen: Offenes wird ergänzt, sonst zählt nur die neue Menge. */
export function noteAfterAdd(
  existing: { state: unknown; note: string | null } | null,
  addition: string | null,
): string | null {
  return existing?.state === 'open' ? appendNote(existing.note, addition) : addition || null;
}

export type AddDecision =
  | { kind: 'create'; note: string | null }
  | { kind: 'reopen'; note: string | null }
  | { kind: 'alreadyOpen'; note: string | null; noteChanged: boolean };

/**
 * Was passiert beim Hinzufügen eines Artikels? Es gibt je Artikel höchstens einen Listeneintrag
 * (deterministische ID): fehlt er → anlegen; erledigt/entfernt → wieder öffnen (neue Spezifikation);
 * schon offen → nicht doppelt anlegen, Spezifikation höchstens ergänzen.
 */
export function decideAdd(
  existing: { state: ShoppingState; note: string | null } | null,
  note: string | null,
): AddDecision {
  if (!existing) return { kind: 'create', note };
  if (existing.state !== 'open') return { kind: 'reopen', note };
  const merged = appendNote(existing.note, note);
  return { kind: 'alreadyOpen', note: merged, noteChanged: merged !== existing.note };
}

// ---------------------------------------------------------------------------
// Liste nach Ladenbereichen
// ---------------------------------------------------------------------------

export type ListEntry = {
  id: string;
  itemName: string;
  note: string | null;
  categoryId: string | null;
};
export type CategoryInfo = { id: string; name: string; sortOrder: number };
export type ListSection<T> = { key: string; title: string; data: T[] };

/** Eine Gruppe, nach der sortiert wird: Kategorie, Lagerort … */
export type GroupInfo = { id: string; name: string; sortOrder: number };

/**
 * Gruppiert Einträge nach `keyOf` in der Reihenfolge der Gruppen, innerhalb alphabetisch.
 * Einträge ohne (bekannte) Gruppe landen am Ende unter `otherTitle` (Schlüssel `other`).
 */
export function groupEntries<T extends { itemName: string }>(
  entries: T[],
  keyOf: (entry: T) => string | null,
  groups: GroupInfo[],
  otherTitle: string,
): ListSection<T>[] {
  const known = new Map(groups.map((g) => [g.id, g]));
  const buckets = new Map<string, T[]>();
  for (const entry of entries) {
    const raw = keyOf(entry);
    const key = raw && known.has(raw) ? raw : '';
    buckets.set(key, [...(buckets.get(key) ?? []), entry]);
  }

  const sections = [...buckets.entries()].map(([key, data]) => ({
    key: key || 'other',
    title: key ? known.get(key)!.name : otherTitle,
    order: key ? known.get(key)!.sortOrder : Number.MAX_SAFE_INTEGER,
    data: [...data].sort((a, b) => a.itemName.localeCompare(b.itemName, 'de')),
  }));
  sections.sort((a, b) => a.order - b.order);
  return sections.map(({ key, title, data }) => ({ key, title, data }));
}

/**
 * Gruppiert offene Einträge nach Kategorie (Reihenfolge der Kategorien = Weg durch den Laden),
 * innerhalb alphabetisch. Einträge ohne (bekannte) Kategorie landen am Ende unter `otherTitle`.
 */
export function groupByCategory<T extends ListEntry>(
  entries: T[],
  categories: CategoryInfo[],
  otherTitle: string,
): ListSection<T>[] {
  return groupEntries(entries, (e) => e.categoryId, categories, otherTitle);
}

// ---------------------------------------------------------------------------
// Abhaken und Rückgängig (B3, B4)
// ---------------------------------------------------------------------------

/** Was beim Abhaken mit dem Vorrat passiert – und was Rückgängig wiederherstellen muss. */
export type PantryEffect =
  | { kind: 'none' }
  | { kind: 'create'; locationId: string | null }
  | { kind: 'update'; previousStatus: PantryStatus };

/**
 * Abhaken setzt den Vorrat auf „da“: bestehenden Eintrag ändern oder am Standard-Lagerort anlegen.
 * Artikel, die nicht im Vorrat geführt werden (Geschenkpapier), bleiben unberührt.
 * Ein gelöschter Vorratseintrag zählt als nicht vorhanden.
 */
export function pantryEffectOfCheckOff(
  item: { trackInPantry: boolean; defaultLocationId: string | null },
  pantry: { status: PantryStatus; deletedAt: string | null } | null,
): PantryEffect {
  if (!item.trackInPantry) return { kind: 'none' };
  if (!pantry || pantry.deletedAt) return { kind: 'create', locationId: item.defaultLocationId };
  return { kind: 'update', previousStatus: pantry.status };
}

// ---------------------------------------------------------------------------
// Kategorie-Reihenfolge (B2)
// ---------------------------------------------------------------------------

/**
 * Verschiebt eine Kategorie um eine Position nach oben (-1) oder unten (+1).
 * Gibt nur die Kategorien zurück, deren `sortOrder` sich ändert; die Reihenfolge wird dabei
 * auf 0, 1, 2 … durchnummeriert (doppelte Werte aus alten Daten verschwinden so nebenbei).
 */
export function moveCategory(
  categories: CategoryInfo[],
  id: string,
  direction: -1 | 1,
): { id: string; sortOrder: number }[] {
  const ordered = [...categories].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'de'),
  );
  const from = ordered.findIndex((c) => c.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ordered.length) return [];
  [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
  return ordered
    .map((c, index) => ({ id: c.id, sortOrder: index, before: c.sortOrder }))
    .filter((c) => c.sortOrder !== c.before)
    .map(({ id: changedId, sortOrder }) => ({ id: changedId, sortOrder }));
}

// ---------------------------------------------------------------------------
// Zuletzt gekauft und Vorschlagschips (B3, B5)
// ---------------------------------------------------------------------------

/** „Zuletzt gekauft“ zeigt Einträge, die in diesen Tagen abgehakt wurden. */
export const RECENT_DAYS = 30;

/** So lange nach dem Abhaken nimmt ein Tipp in „Zuletzt gekauft“ das Abhaken ganz zurück. */
export const UNDO_WINDOW_MS = 15 * 60 * 1000;

/**
 * Ab wann ein Eintrag als „zuletzt gekauft“ gilt. Auf den Tagesbeginn gerundet, damit sich
 * die Abfrage nicht bei jedem Rendern ändert.
 */
export function recentCutoff(now: Date): string {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - RECENT_DAYS);
  return start.toISOString();
}

/**
 * Was ein Tipp in „Zuletzt gekauft“ bedeutet:
 * - Gerade erst abgehakt (auf diesem Gerät, im Zeitfenster) → Versehen: Abhaken komplett
 *   zurücknehmen, also auch Kauf und Vorratsstatus (B3).
 * - Sonst → „brauchen wir wieder“: Eintrag wieder öffnen, der Kauf bleibt (B5).
 */
export function recentTapAction(checkedOffAt: number | null, now: number): 'undo' | 'reopen' {
  if (checkedOffAt !== null && now - checkedOffAt <= UNDO_WINDOW_MS) return 'undo';
  return 'reopen';
}

/**
 * Vorschlagschips bei leerem Eingabefeld: die am häufigsten gekauften Artikel, die gerade
 * nicht offen auf der Liste stehen. Nie Gekauftes erscheint nicht.
 */
export function topSuggestions<T extends { id: string; name: string; purchaseCount: number }>(
  catalog: T[],
  openItemIds: Iterable<string>,
  limit = 8,
): T[] {
  const open = new Set(openItemIds);
  return catalog
    .filter((i) => i.purchaseCount > 0 && !open.has(i.id))
    .sort((a, b) => b.purchaseCount - a.purchaseCount || a.name.localeCompare(b.name, 'de'))
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Import rückgängig machen
// ---------------------------------------------------------------------------

/** Was Rückgängig an einem Listeneintrag wiederherstellt (Stand vor dem Import). */
export type ShoppingSnapshot = {
  state: ShoppingState;
  note: string | null;
  source: ShoppingSource;
  recipeId: string | null;
  addedBy: string | null;
  doneAt: string | null;
  doneBy: string | null;
  deletedAt: string | null;
};

/**
 * Rückgängig für einen Eintrag des Imports: `before` = Stand vor dem Import (null = gab es nicht),
 * `after` = was der Import hinterlassen hat, `current` = jetziger Stand. Neue Einträge werden
 * entfernt (nie hart gelöscht), alle anderen bekommen ihren alten Stand zurück. Hat sich der
 * Eintrag seit dem Import geändert (abgehakt, Menge bearbeitet), bleibt er, wie er ist (null).
 */
export function importUndoChange(
  before: ShoppingSnapshot | null,
  after: { state: ShoppingState; note: string | null },
  current: { state: ShoppingState; note: string | null } | null,
): Partial<ShoppingSnapshot> | null {
  if (!current || current.state !== after.state || current.note !== after.note) return null;
  if (!before) return { state: 'removed' };
  return { ...before };
}

/** Teilt Einträge in Zeilen zu je `size` (Kachel-Ansicht); `size` 1 = eine Zeile je Eintrag. */
export function chunkRows<T>(entries: T[], size: number): T[][] {
  const step = Math.max(1, Math.floor(size));
  const rows: T[][] = [];
  for (let i = 0; i < entries.length; i += step) rows.push(entries.slice(i, i + step));
  return rows;
}
