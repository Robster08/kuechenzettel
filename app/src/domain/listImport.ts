/**
 * Einkaufsliste aus eingefügtem Text (Chat, Notiz, Wochenplan von ChatGPT). Erkannt wird per KI
 * (Edge Function `recipe-import`, kind 'list'), ohne Netz mit `parseListText`. Das Ergebnis ist
 * nur ein Vorschlag: Die App zeigt es mit Haken, auf die Liste kommt erst die Auswahl.
 */
import { newId } from './ids';
import { displayItemName, normalizeItemName } from './names';
import { cleanImportLine, parseIngredientLine, resolveIngredient } from './recipeText';

export type ParsedListItem = { name: string; quantity: string };

/** Ein Vorschlag in der Vorschau: Katalogartikel (itemId) oder neuer Name. */
export type ListImportEntry = {
  key: string;
  itemId: string | null;
  name: string;
  quantity: string;
};

/** Obergrenzen gegen ausufernde Antworten (echte Listen sind kurz). */
const MAX_ITEMS = 200;
const MAX_NAME = 80;
const MAX_QUANTITY = 120;

// ---------------------------------------------------------------------------
// Ohne KI
// ---------------------------------------------------------------------------

const CHATTY =
  /^(?:hier|gerne|klar|natürlich|super|sure|okay|ok|here|let me|lass mich|viel spaß)(?![a-zäöüß])/i;
const TITLE = /^(?:einkauf(?:sliste|en|szettel)?|shopping\s*list|liste|to\s*buy)(?![a-zäöüß])/i;
/** Abhak-Kästchen aus Notiz-Apps: „[ ] Milch“, „[x] Brot“, „☐ Eier“. */
const CHECKBOX = /^\s*(?:[-*]\s*)?\[[ xX]?\]\s*|^\s*[☐☑✓✔]\s*/u;

/**
 * Text Zeile für Zeile in Artikel zerlegen: Aufzählungszeichen und Emojis weg, Überschriften
 * („Kühlregal:“), Titel („Einkaufsliste“) und Plauderei überspringen. „Milch 2x“ → Milch, „2“;
 * Komma-Listen („Milch, Eier, Brot“) werden einzelne Artikel. Doppelte Artikel werden zu einem,
 * die Mengen mit „ + “ verbunden.
 */
export function parseListText(input: string): ParsedListItem[] {
  const items: ParsedListItem[] = [];
  for (const raw of input.split(/\r?\n/)) {
    const { text: cleaned, heading } = cleanImportLine(raw.replace(CHECKBOX, ''));
    let text = cleaned.replace(/[!?]+$/, '').trim();
    if (!text || heading || text.endsWith(':')) continue;
    if (CHATTY.test(text) || TITLE.test(text)) continue;
    // Lange Sätze sind keine Listeneinträge („Lass mich wissen, ob …“).
    if (text.length > 80 || text.split(/\s+/).length > 8) continue;

    // „Milch 2x“, „Milch x2“ → „Milch 2“
    text = text.replace(/\s+(?:(\d+)\s*x|x\s*(\d+))$/i, (_, a: string, b: string) => ` ${a ?? b}`);

    // Mehrere Kommas ohne Zahlen: eine Komma-Liste („milch, eier, brot“).
    const parts =
      !/\d/.test(text) && (text.match(/,/g) ?? []).length >= 2 ? text.split(',') : [text];
    for (const part of parts) {
      for (const p of parseIngredientLine(part)) {
        items.push({ name: p.name, quantity: p.quantity });
      }
    }
  }
  return mergeParsed(items).slice(0, MAX_ITEMS);
}

function mergeParsed(items: ParsedListItem[]): ParsedListItem[] {
  const merged: ParsedListItem[] = [];
  for (const i of items) {
    const existing = merged.find((m) => normalizeItemName(m.name) === normalizeItemName(i.name));
    if (existing) {
      existing.quantity = [existing.quantity, i.quantity]
        .filter(Boolean)
        .join(' + ')
        .slice(0, MAX_QUANTITY);
    } else {
      merged.push({ ...i });
    }
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Mit KI
// ---------------------------------------------------------------------------

/**
 * Antwort der Edge Function (kind 'list') prüfen: `{ items: [{ name, quantity }] }`. Leere Namen
 * fallen weg, überlange werden ignoriert. Gibt null zurück, wenn die Form nicht stimmt.
 */
export function parseAiList(value: unknown): ParsedListItem[] | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = (value as Record<string, unknown>).items;
  if (!Array.isArray(raw)) return null;
  const items: ParsedListItem[] = [];
  for (const entry of raw.slice(0, MAX_ITEMS) as unknown[]) {
    if (typeof entry !== 'object' || entry === null) return null;
    const e = entry as Record<string, unknown>;
    if (typeof e.name !== 'string') return null;
    const name = e.name.trim();
    if (!name || name.length > MAX_NAME) continue;
    const quantity = typeof e.quantity === 'string' ? e.quantity.trim().slice(0, MAX_QUANTITY) : '';
    items.push({ name, quantity });
  }
  return mergeParsed(items);
}

// ---------------------------------------------------------------------------
// Zuordnung zum Katalog
// ---------------------------------------------------------------------------

/**
 * Vorschläge für die Vorschau: jeder Artikel dem Katalog zugeordnet (wie bei Rezepten:
 * Einzahl/Mehrzahl, „Knoblauchzehen“ → Knoblauch). Landen zwei Einträge beim selben Artikel,
 * wird daraus einer mit beiden Mengen.
 */
export function entriesFromParsed(
  parsed: ParsedListItem[],
  catalog: { id: string; name: string; nameNormalized: string }[],
): ListImportEntry[] {
  const entries: ListImportEntry[] = [];
  for (const p of parsed) {
    const resolved = resolveIngredient(p.name, catalog);
    const quantity = [p.quantity, resolved.extra].filter(Boolean).join(' ');
    const normalized = normalizeItemName(resolved.name);
    const existing = entries.find(
      (e) =>
        (resolved.itemId !== null && e.itemId === resolved.itemId) ||
        normalizeItemName(e.name) === normalized,
    );
    if (existing) {
      existing.quantity = [existing.quantity, quantity].filter(Boolean).join(' + ');
      continue;
    }
    entries.push({
      key: newId(),
      itemId: resolved.itemId,
      name: resolved.itemId ? resolved.name : displayItemName(resolved.name),
      quantity,
    });
  }
  return entries;
}
