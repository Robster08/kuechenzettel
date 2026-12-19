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
    // Tabelle (aus ChatGPT kopiert oder Markdown): Spalte 1 = Artikel, Spalte 2 = Menge.
    const columns = tableColumns(raw);
    if (columns) {
      items.push(...fromColumns(columns.name, columns.quantity));
      continue;
    }
    const { text: cleaned, heading } = cleanImportLine(raw.replace(CHECKBOX, ''));
    let text = cleaned.replace(/[!?]+$/, '').trim();
    if (!text || heading || text.endsWith(':')) continue;
    if (CHATTY.test(text) || TITLE.test(text)) continue;
    // Einleitung vor einer Komma-Liste weg („Bring bitte noch mit: Eier, Quark“, „Kühlregal:
    // Milch, Butter“). Ohne Komma dahinter bleibt es eine Menge („Mehl: 200 g“).
    const lead = text.match(/^[^:,]+:\s*(.*,.*)$/);
    if (lead) text = lead[1].trim();
    // Mehrere Kommas ohne Zahlen, jedes Stück kurz: eine Komma-Liste („milch, eier, brot“) –
    // die darf auch lang sein. Ein Satz mit Kommas hat längere Stücke.
    const pieces = text.split(',').filter((p) => p.trim());
    const commaList =
      !/\d/.test(text) &&
      pieces.length >= 3 &&
      pieces.every((p) => p.trim().length <= MAX_NAME && p.trim().split(/\s+/).length <= 4);
    // Lange Sätze sind keine Listeneinträge („Lass mich wissen, ob …“).
    if (!commaList && (text.length > 80 || text.split(/\s+/).length > 8)) continue;

    // „Milch 2x“, „Milch x2“ → „Milch 2“
    text = text.replace(/\s+(?:(\d+)\s*x|x\s*(\d+))$/i, (_, a: string, b: string) => ` ${a ?? b}`);

    const parts = commaList ? pieces : [text];
    for (const part of parts) {
      for (const p of parseIngredientLine(part)) {
        items.push({ name: p.name, quantity: p.quantity });
      }
    }
  }
  return mergeParsed(items).slice(0, MAX_ITEMS);
}

/** Kopfzeilen von Tabellen („Artikel | Menge“) – keine Artikel. */
const TABLE_HEADER = /^(?:artikel|zutat(?:en)?|produkt|lebensmittel|was|item|ingredient)$/i;

/**
 * Zeile einer Tabelle in Name und Menge zerlegen: Tabulator („Butter⇥250 g“) oder Markdown
 * („| Butter | 250 g |“). Trennzeilen („|---|---|“) und Kopfzeilen ergeben null wie normale Zeilen
 * – die Kopfzeile wird über `TABLE_HEADER` erkannt und als leere Spalte übersprungen.
 */
function tableColumns(line: string): { name: string; quantity: string } | null {
  // Echte Tabellenzeilen sind kurz; begrenzt auch die Zahl der Artikel aus einer Zeile.
  const raw = line.slice(0, 300);
  let cells: string[];
  if (raw.includes('\t')) {
    cells = raw.split('\t');
  } else if (/^\s*\|.*\|\s*$/.test(raw)) {
    cells = raw.trim().slice(1, -1).split('|');
  } else {
    return null;
  }
  cells = cells.map((c) => c.trim()).filter(Boolean);
  const [first = '', second = ''] = cells;
  // Trennzeile oder Kopfzeile: als Tabelle erkannt, aber ohne Artikel.
  if (!first || /^[-:\s]+$/.test(first) || TABLE_HEADER.test(first)) {
    return { name: '', quantity: '' };
  }
  return { name: first, quantity: second };
}

/**
 * Artikel aus einer Tabellenzeile. „Frische Kräuter: Petersilie, Rosmarin, Thymian⇥je 1 Bund“ →
 * drei Artikel mit „1 Bund“; „Zimt und Vanillezucker⇥je 1 Packung“ → zwei. Zusätze im Namen
 * („Garnelen, roh, geschält“, „Birnen (Conference)“) wandern hinter die Menge.
 */
function fromColumns(nameColumn: string, quantityColumn: string): ParsedListItem[] {
  const name = cleanImportLine(nameColumn).text;
  if (!name) return [];
  let quantity = cleanImportLine(quantityColumn).text;
  const each = /^je\s+/i.test(quantity);
  if (each) quantity = quantity.replace(/^je\s+/i, '');

  // „Frische Kräuter: A, B, C“ → A, B, C (Oberbegriff vor dem Doppelpunkt fällt weg).
  const colon = name.indexOf(':');
  if (colon > 0 && name.slice(colon + 1).trim()) {
    return name
      .slice(colon + 1)
      .split(/\s*(?:,|\bund\b|&)\s*/)
      .filter((p) => p.trim())
      .map((p) => ({ name: displayItemName(p), quantity }));
  }
  // „je“: mehrere Artikel mit derselben Menge („Zimt und Vanillezucker“).
  const parts = each ? name.split(/\s*(?:,|\bund\b|&)\s*/).filter((p) => p.trim()) : [name];
  return parts.flatMap((part) => {
    // In der Namensspalte ist alles nach dem ersten Komma ein Zusatz („Rote Bete, Scheiben“).
    const comma = part.indexOf(',');
    const base = comma > 0 ? part.slice(0, comma) : part;
    const extra = comma > 0 ? part.slice(comma + 1).trim() : '';
    const [parsed] = parseIngredientLine(base);
    if (!parsed) return [];
    return [
      {
        name: parsed.name,
        quantity: [quantity, parsed.quantity, extra].filter(Boolean).join(', '),
      },
    ];
  });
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
