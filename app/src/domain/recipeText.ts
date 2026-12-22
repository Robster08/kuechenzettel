/**
 * Rezept aus eingefügtem Text erkennen (M3b, ohne KI): Beschreibungen von Instagram-Posts und
 * Antworten von ChatGPT/Claude. Das Ergebnis ist nur ein Vorschlag fürs Formular – der Nutzer
 * prüft und speichert (wie alle Import-Ergebnisse).
 *
 * Vorgehen: Zeilen säubern (Markdown, Emojis, Hashtags, Links), Abschnitte an Überschriften
 * erkennen („Zutaten“, „Zubereitung“, „Tipp“), Eckdaten (Portionen, Zeit) aus kurzen Zeilen
 * lesen. Ohne Überschriften: Zeilen mit Menge oder Aufzählungszeichen sind Zutaten, nummerierte
 * Zeilen Schritte.
 */
import { newId } from './ids';
import type { RecipeCategory } from './recipeCategories';
import { displayItemName, normalizeItemName } from './names';
import type { DraftIngredient, RecipeDraft } from './recipes';

export type ParsedIngredient = { name: string; quantity: string; optional: boolean };

export type ParsedRecipe = {
  title: string;
  servings: string;
  duration: string;
  ingredients: ParsedIngredient[];
  steps: string[];
  notes: string;
  /** Vorgeschlagene Kategorien (z. B. aus den Rezeptdaten einer Webseite); fehlt meist. */
  categories?: RecipeCategory[];
};

// ---------------------------------------------------------------------------
// Zeilen säubern
// ---------------------------------------------------------------------------

type Line = {
  text: string;
  /** Text vor dem ersten Emoji – für den Titel („Gnocchi-Pfanne 🍅 sooo lecker!“). */
  beforeEmoji: string;
  /** Markdown-Überschrift oder ganz fette Zeile. */
  heading: boolean;
  /** Begann mit Aufzählungszeichen (auch Emoji als Aufzählungszeichen). */
  bullet: boolean;
  /** Begann mit „1.“, „2)“, „1️⃣“ oder „Schritt 3:“. */
  numbered: boolean;
  /** Stand eine Leerzeile davor. */
  afterBlank: boolean;
};

// Drei Literale statt eines aus `.source` abgeleiteten Musters: Babel schreibt Regexes mit
// `u`-Flag für Hermes um, die abgeleitete Fassung träfe Emojis außerhalb der BMP nicht mehr.
const EMOJI =
  /[\u{1F000}-\u{1FAFF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{25A0}-\u{25FF}\u{2190}-\u{21FF}\u{FE0F}\u{200D}\u{E0020}-\u{E007F}]/u;
const EMOJI_ALL =
  /[\u{1F000}-\u{1FAFF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{25A0}-\u{25FF}\u{2190}-\u{21FF}\u{FE0F}\u{200D}\u{E0020}-\u{E007F}]/gu;
const STARTS_WITH_EMOJI =
  /^\s*[\u{1F000}-\u{1FAFF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{25A0}-\u{25FF}\u{2190}-\u{21FF}]/u;
const URL = /https?:\/\/\S+/g;
const LETTER_AFTER = '(?![a-zäöüß])';

function cleanLine(raw: string, afterBlank: boolean): Line {
  // Zahlen-Emojis („1️⃣“, „🔟“) sind Schrittnummern.
  let text = raw.replace(/(\d)️?⃣/gu, '$1. ').replace(/\u{1F51F}/gu, '10. ');
  const heading = /^\s*#{1,6}\s+/.test(text) || /^\s*(\*\*|__)[^*_]+(\*\*|__)\s*:?\s*$/.test(text);
  text = text
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/^\s*>\s*/, '')
    .replace(/\*\*|__/g, '')
    .replace(URL, ' ')
    .replace(/(^|\s)#[^\s#]+/g, ' ');

  const startsWithEmoji = STARTS_WITH_EMOJI.test(text);
  const emojiAt = text.search(EMOJI);
  const beforeEmoji = emojiAt > 0 ? squash(text.slice(0, emojiAt)) : '';
  text = squash(text.replace(EMOJI_ALL, ' '));

  let bullet = startsWithEmoji;
  const bulletMatch = /^(?:[-*+]\s+|[•·–—▪]\s*)/.exec(text);
  if (bulletMatch) {
    bullet = true;
    text = text.slice(bulletMatch[0].length);
  }
  text = text.replace(/(^|\s)\*([^*]+)\*(?=\s|$|[.,:;!?])/g, '$1$2');

  let numbered = false;
  const numberMatch = /^(?:schritt\s*\d{1,2}\s*[.):–-]?\s*|\d{1,2}\s*[.)]\s+(?=\S))/i.exec(text);
  if (numberMatch) {
    numbered = true;
    text = text.slice(numberMatch[0].length);
  }
  return { text: text.trim(), beforeEmoji, heading, bullet, numbered, afterBlank };
}

/** Eine Zeile säubern wie beim Rezept (Markdown, Emojis, Hashtags, Links, Aufzählungszeichen). */
export function cleanImportLine(raw: string): { text: string; heading: boolean } {
  const line = cleanLine(raw, false);
  return { text: line.text, heading: line.heading };
}

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

// ---------------------------------------------------------------------------
// Abschnitte und Eckdaten
// ---------------------------------------------------------------------------

type Section = 'ingredients' | 'steps' | 'notes';

const SECTIONS: [Section, RegExp][] = [
  [
    'ingredients',
    new RegExp(
      `^(?:die\\s+)?(?:zutaten(?:liste)?|ingredients|einkaufsliste|(?:was\\s+)?(?:du|ihr)\\s+brauch(?:st|t)|das\\s+brauch(?:st|t)\\s+(?:du|ihr))${LETTER_AFTER}`,
      'i',
    ),
  ],
  [
    'steps',
    new RegExp(
      `^(?:zubereitung|anleitung|(?:und\\s+)?so\\s+geht[’']?s|los\\s+geht[’']?s|schritte|arbeitsschritte|zubereitungsschritte|instructions|method|directions)${LETTER_AFTER}`,
      'i',
    ),
  ],
  [
    'notes',
    new RegExp(
      `^(?:tipps?|hinweise?|notizen?|anmerkungen?|varianten?|serviervorschlag|extra[\\s-]?tipp|pro[\\s-]?tipp)${LETTER_AFTER}`,
      'i',
    ),
  ],
];

/** Überschrift eines Abschnitts? Rest der Zeile (nach „Zutaten:“) bleibt erhalten. */
function sectionOf(text: string): { section: Section; rest: string } | null {
  if (text.length > 60) return null;
  for (const [section, pattern] of SECTIONS) {
    const match = pattern.exec(text);
    if (match) return { section, rest: text.slice(match[0].length).replace(/^[\s:–-]+/, '') };
  }
  return null;
}

/** Portionen aus „4 Portionen“, „Portionen: 4“, „für 2 Personen“ (mit `bareFuer` auch „für 4“). */
function servingsIn(text: string, bareFuer = false): number | null {
  const after = new RegExp(
    `(\\d+)\\s*(?:[-–]\\s*\\d+\\s*)?(?:portionen|portion|personen|person|pers\\.?|servings)${LETTER_AFTER}`,
    'i',
  ).exec(text);
  if (after) return Number(after[1]);
  const before = /(?:portionen|personen|servings)\s*:?\s*(\d+)/i.exec(text);
  if (before) return Number(before[1]);
  if (bareFuer) {
    const fuer = /f(?:ü|ue)r\s+(\d+)(?!\s*(?:min|g|kg|ml|l|std|°|\d))/i.exec(text);
    if (fuer) return Number(fuer[1]);
  }
  return null;
}

/** Minuten aus „30 Minuten“, „1 Std. 15 Min.“, „1,5 Stunden“, „20–25 min“ (obere Grenze). */
function minutesIn(text: string): number | null {
  let total = 0;
  let found = false;
  const hours = new RegExp(
    `(\\d+(?:[.,]\\d+)?)\\s*(?:std\\.?|stunden?|h)${LETTER_AFTER}`,
    'i',
  ).exec(text);
  if (hours) {
    total += Math.round(Number(hours[1].replace(',', '.')) * 60);
    found = true;
  }
  const minutes = new RegExp(
    `(\\d+)(?:\\s*(?:-|–|bis)\\s*(\\d+))?\\s*(?:min(?:\\.|uten?)?)${LETTER_AFTER}`,
    'i',
  ).exec(text);
  if (minutes) {
    total += Number(minutes[2] ?? minutes[1]);
    found = true;
  }
  return found ? total : null;
}

const TIME_WORDS = /zeit|dauer|time|gesamt|insgesamt|fertig|vorbereitung|kochen|backen/i;

/** Kurze Zeile mit Portionen oder Zeit („Portionen: 2“, „Zubereitungszeit: 25 Min.“). */
function isMeta(text: string): boolean {
  if (text.length > 80) return false;
  if (servingsIn(text) !== null) return true;
  return minutesIn(text) !== null && (TIME_WORDS.test(text) || wordCount(text) <= 3);
}

/** Gesamtzeit, wenn angegeben; sonst Summe der Einzelzeiten (Vorbereitung + Backen). */
function durationFrom(metaTexts: string[]): number | null {
  // Komma nur mit Leerzeichen danach trennt („1,5 Stunden“ bleibt ganz).
  const parts = metaTexts.flatMap((t) => t.split(/[|·•;/]|,\s/)).map((p) => p.trim());
  const timed = parts
    .map((p) => ({ part: p, minutes: minutesIn(p) }))
    .filter((p): p is { part: string; minutes: number } => p.minutes !== null);
  const total = timed.find((p) => /gesamt|insgesamt|total/i.test(p.part));
  if (total) return total.minutes;
  if (timed.length === 0) return null;
  return timed.reduce((sum, p) => sum + p.minutes, 0);
}

// ---------------------------------------------------------------------------
// Zutatenzeilen
// ---------------------------------------------------------------------------

// prettier-ignore
const UNITS = [
  'g', 'gr', 'gramm', 'kg', 'kilo', 'mg', 'ml', 'cl', 'dl', 'l', 'liter',
  'el', 'tl', 'essl', 'teel', 'esslöffel', 'teelöffel', 'msp', 'messerspitze', 'messerspitzen',
  'prise', 'prisen', 'bund', 'bd', 'dose', 'dosen', 'pck', 'pk', 'päckchen', 'packung', 'packungen',
  'pkg', 'stück', 'stk', 'st', 'becher', 'tasse', 'tassen', 'cup', 'cups', 'glas', 'gläser',
  'scheibe', 'scheiben', 'handvoll', 'stange', 'stangen', 'stängel', 'zweig', 'zweige', 'blatt',
  'blätter', 'kopf', 'köpfe', 'knolle', 'knollen', 'spritzer', 'schuss', 'tropfen', 'beutel',
  'würfel', 'tüte', 'tüten', 'flasche', 'flaschen', 'rolle', 'rollen', 'schale', 'schalen',
];

const NUM = '(?:\\d+(?:[.,]\\d+)?(?:\\s*/\\s*\\d+)?|[½¼¾⅓⅔⅛])';
const AMOUNT = `(?:(?:ca\\.?|etwa|circa)\\s*)?(?:\\d+\\s+[½¼¾⅓⅔]|\\d+\\s+\\d/\\d|${NUM})(?:\\s*(?:-|–|bis)\\s*${NUM})?`;
const WORD_AMOUNT = `(?:eine?\\s+halbe|ein\\s+paar|eine[nm]?|ein|zwei|drei|vier|fünf|sechs|acht|zehn|einige|etwas|wenig|reichlich|halbe?)${LETTER_AFTER}`;
const UNIT = `(?:${[...UNITS].sort((a, b) => b.length - a.length).join('|')})\\.?${LETTER_AFTER}`;

const LEADING = new RegExp(`^(${AMOUNT}|${WORD_AMOUNT})\\s*(${UNIT})?\\s*(?:x\\s+)?`, 'i');
const LEADING_NUMBER = new RegExp(`^${AMOUNT}`, 'i');
const TRAILING = new RegExp(`^(.+?)[\\s:,–-]+(${AMOUNT})\\s*(${UNIT})?\\s*$`, 'i');

/** Wendungen, die keine Zutat sind, aber zur Menge gehören. */
const PHRASES =
  /\b(?:nach\s+belieben|nach\s+geschmack|zum\s+(?:bestreuen|garnieren|servieren|anbraten|braten|abschmecken)|für\s+die\s+form)\b/gi;

function startsWithQuantity(text: string): boolean {
  return LEADING_NUMBER.test(text);
}

/** Großgeschriebene Wörter – im Deutschen meist Zutaten („Salz“, nicht „gewürfelt“). */
function isNounList(parts: string[]): boolean {
  return parts.every((p) => wordCount(p) >= 1 && wordCount(p) <= 2 && /^[A-ZÄÖÜ]/.test(p.trim()));
}

/**
 * Eine Zutatenzeile in Menge und Name zerlegen: „200 g Mehl (Type 405)“ → Mehl, „200 g, Type 405“;
 * „Parmesan nach Belieben“ → Parmesan, „nach Belieben“; „Salz & Pfeffer“ → zwei Zutaten.
 */
export function parseIngredientLine(line: string): ParsedIngredient[] {
  let text = squash(line);
  let optional = false;
  if (/\boptional\b/i.test(text)) {
    optional = true;
    text = squash(text.replace(/\(?\s*\boptional\b\s*\)?:?/gi, ' '));
  }

  const extras: string[] = [];
  text = squash(
    text.replace(PHRASES, (phrase) => {
      extras.push(phrase.toLowerCase());
      return ' ';
    }),
  );

  let amount = '';
  const leading = LEADING.exec(text);
  if (leading && leading[0].trim() && text.slice(leading[0].length).trim()) {
    amount = squash([leading[1], leading[2]].filter(Boolean).join(' '));
    text = text.slice(leading[0].length);
  } else {
    const trailing = TRAILING.exec(text);
    if (trailing && !/typ(?:e)?$/i.test(trailing[1].trim())) {
      amount = squash([trailing[2], trailing[3]].filter(Boolean).join(' '));
      text = trailing[1];
    }
  }

  // Ohne Menge: „Salz und Pfeffer“, „Salz, Pfeffer, Paprika“ → einzelne Zutaten.
  if (!amount && extras.length === 0) {
    const parts = text.split(/\s*(?:,|\bund\b|&)\s*/).filter((p) => p.trim());
    if (parts.length > 1 && isNounList(parts)) {
      return parts.map((p) => ({ name: displayItemName(p), quantity: '', optional }));
    }
  }

  // Auch mit Klammer in der Klammer (Chefkoch: „Öl (neutrales (z.B. Sonnenblumenöl))“).
  text = text.replace(/\(((?:[^()]|\([^()]*\))*)\)/g, (_, inner: string) => {
    if (inner.trim()) extras.unshift(inner.trim());
    return ' ';
  });
  // Übrig gebliebene einzelne Klammern gehören nicht in den Artikelnamen.
  text = squash(text.replace(/[()]/g, ' '));
  const comma = /\s*(?:,|\s[–-]\s)\s*/.exec(text);
  if (comma) {
    const rest = text.slice(comma.index + comma[0].length).trim();
    if (rest) extras.unshift(rest);
    text = text.slice(0, comma.index);
  }

  const name = displayItemName(text.replace(/[.;:]+$/, ''));
  if (!name) return [];
  const quantity = [amount, extras.join(', ')].filter(Boolean).join(amount ? ', ' : '');
  return [{ name, quantity, optional }];
}

// ---------------------------------------------------------------------------
// Ganzer Text
// ---------------------------------------------------------------------------

const CHATTY = /^(?:hier|gerne|klar|natürlich|super|sure|okay|ok|absolut)(?![a-zäöüß])/i;

function titleFrom(lines: Line[]): { title: string; index: number } {
  const usable = (l: Line) =>
    l.text &&
    !l.numbered &&
    !l.bullet &&
    !l.text.endsWith(':') &&
    !CHATTY.test(l.text) &&
    !startsWithQuantity(l.text) &&
    l.text.length <= 120;
  let index = lines.findIndex((l) => l.heading && usable(l));
  if (index < 0) index = lines.findIndex(usable);
  if (index < 0) return { title: '', index: -1 };
  const line = lines[index] as Line;
  const raw = line.beforeEmoji.length >= 3 ? line.beforeEmoji : line.text;
  const title = raw
    .replace(/^rezept\s*:\s*/i, '')
    .replace(/\s*\((?:f(?:ü|ue)r\s+)?\d+\s*(?:portionen|personen)[^)]*\)/i, '')
    .replace(/[\s:–-]+$/, '')
    .trim();
  return { title, index };
}

/** Schritte zusammensetzen: unnummerierte Zeilen hängen am vorigen Schritt (Unterpunkte). */
function buildSteps(lines: Line[]): string[] {
  const anyNumbered = lines.some((l) => l.numbered);
  const steps: string[] = [];
  for (const line of lines) {
    if (!line.numbered && line.text.endsWith(':') && wordCount(line.text) <= 4) continue;
    if (anyNumbered && !line.numbered && steps.length > 0) {
      // Nach einer Leerzeile ist die Schrittliste zu Ende („Speichert euch das Rezept!“).
      if (line.afterBlank) continue;
      steps[steps.length - 1] = `${steps[steps.length - 1]} ${line.text}`;
      continue;
    }
    steps.push(line.text);
  }
  return steps;
}

export function parseRecipeText(input: string): ParsedRecipe {
  const urls = input.match(URL) ?? [];
  const preamble: Line[] = [];
  const ingredientLines: Line[] = [];
  const stepLines: Line[] = [];
  const noteLines: string[] = [];
  const metaTexts: string[] = [];
  let servings: number | null = null;
  // 'closed': nach einem einzeiligen Tipp („Tipp: …“) folgt nur noch Beiwerk („Guten Appetit!“).
  let section: Section | 'closed' | null = null;
  let inlineNote = false;
  let blank = false;

  for (const raw of input.split(/\r?\n/)) {
    const line = cleanLine(raw, blank);
    blank = !line.text;
    if (!line.text) continue;

    const found = line.heading || !line.numbered ? sectionOf(line.text) : null;
    if (found) {
      section = found.section;
      inlineNote = false;
      const rest = found.rest.replace(/:$/, '').trim();
      if (!rest) continue;
      if (section === 'ingredients' && (servingsIn(rest, true) !== null || /^\(.*\)$/.test(rest))) {
        servings ??= servingsIn(rest, true);
        continue;
      }
      const restLine = { ...line, text: rest, heading: false };
      if (section === 'ingredients') {
        for (const part of rest.split(/\s*,\s*/)) ingredientLines.push({ ...restLine, text: part });
      } else if (section === 'steps') stepLines.push(restLine);
      else {
        noteLines.push(rest);
        inlineNote = true;
      }
      continue;
    }

    if (section === null) {
      if (line.heading) metaTexts.push(line.text);
      if (!line.heading && isMeta(line.text)) metaTexts.push(line.text);
      else preamble.push(line);
      continue;
    }
    if (section !== 'steps' && !line.bullet && isMeta(line.text)) {
      metaTexts.push(line.text);
      continue;
    }
    if (section === 'ingredients') {
      // Instagram: nach der Zutatenliste geht es oft ohne Überschrift mit der Zubereitung weiter.
      const prose = !line.bullet && !startsWithQuantity(line.text) && wordCount(line.text) >= 6;
      const step = line.numbered && !startsWithQuantity(line.text);
      if (prose || step) {
        section = 'steps';
        stepLines.push(line);
      } else ingredientLines.push(line);
    } else if (section === 'steps') stepLines.push(line);
    else if (section === 'notes') {
      if (inlineNote && line.afterBlank) section = 'closed';
      else noteLines.push(line.text);
    }
  }

  const { title, index: titleIndex } = titleFrom(preamble);

  // Ohne Überschrift „Zutaten“: Zeilen mit Menge oder Aufzählungszeichen sind Zutaten,
  // nummerierte Zeilen Schritte.
  if (ingredientLines.length === 0) {
    preamble.forEach((line, index) => {
      if (index === titleIndex) return;
      if (line.numbered && !startsWithQuantity(line.text)) stepLines.push(line);
      else if (line.bullet || startsWithQuantity(line.text)) ingredientLines.push(line);
      else if (ingredientLines.length > 0 && wordCount(line.text) >= 4) stepLines.push(line);
    });
  }

  const ingredients = ingredientLines
    .filter((l) => !(l.text.endsWith(':') && !startsWithQuantity(l.text)))
    .flatMap((l) => parseIngredientLine(l.text));

  servings ??= metaTexts.map((t) => servingsIn(t)).find((s) => s !== null) ?? null;
  const duration = durationFrom(metaTexts);
  const notes = [...noteLines, ...(urls[0] ? [`Quelle: ${urls[0]}`] : [])].join('\n');

  return {
    title,
    servings: servings === null ? '' : String(servings),
    duration: duration === null ? '' : String(duration),
    ingredients,
    steps: buildSteps(stepLines),
    notes,
  };
}

// ---------------------------------------------------------------------------
// Abgleich mit dem Katalog
// ---------------------------------------------------------------------------

/** Beschreibende Wörter (normalisiert), die nicht zum Artikel gehören: „frische Champignons“. */
// prettier-ignore
const DESCRIPTORS = new Set([
  'frisch', 'frische', 'frischer', 'frischen', 'frisches', 'bio', 'tk', 'tiefgekuehlt',
  'tiefgekuehlte', 'tiefgekuehlter', 'gehackt', 'gehackte', 'gehackter', 'gehacktes', 'gemahlen',
  'gemahlene', 'gemahlener', 'getrocknet', 'getrocknete', 'getrockneter', 'getrocknetes',
  'gerieben', 'geriebene', 'geriebener', 'grosse', 'grosser', 'grosses', 'kleine', 'kleiner',
  'kleines', 'mittelgrosse', 'mittelgrosser', 'reife', 'reifer', 'weiche', 'weiche', 'kalte',
  'kalter', 'kaltes', 'warme', 'warmes', 'fein', 'grob', 'gewuerfelt', 'gewuerfelte', 'zerlassene',
]);

/** Einzahl/Mehrzahl grob angleichen: „Zwiebel“ ↔ „Zwiebeln“, „Ei“ ↔ „Eier“. */
function variants(normalized: string): string[] {
  const out = [normalized];
  // An sehr kurze Namen nur „-er“ anhängen: „Ei“ → „Eier“, aber nicht „Eis“ oder „Ein“.
  const appended = normalized.length >= 3 ? ['n', 'en', 'e', 's', 'er'] : ['er'];
  for (const suffix of appended) out.push(normalized + suffix);
  for (const suffix of ['en', 'n', 'e', 's', 'er']) {
    if (normalized.endsWith(suffix) && normalized.length - suffix.length >= 3) {
      out.push(normalized.slice(0, -suffix.length));
    }
  }
  return out;
}

export type ResolvedIngredient = {
  itemId: string | null;
  name: string;
  /** Wörter, die vom Namen in die Menge wandern („Zehen“, „frische“). */
  extra: string;
};

/**
 * Zutat einem Katalogartikel zuordnen: gleicher Name (auch Einzahl/Mehrzahl), „Knoblauchzehen“
 * → Knoblauch, „frische Champignons“ → Champignons. Sonst neuer Artikel – ohne beschreibende
 * Wörter, damit der Katalog nicht mit „Frische Champignons“ zuwächst.
 */
export function resolveIngredient(
  name: string,
  catalog: { id: string; name: string; nameNormalized: string }[],
): ResolvedIngredient {
  const byName = new Map(catalog.map((item) => [item.nameNormalized, item]));
  const find = (normalized: string) => {
    for (const v of variants(normalized)) {
      const hit = byName.get(v);
      if (hit) return hit;
    }
    return undefined;
  };

  const normalized = normalizeItemName(name);
  const direct = find(normalized);
  if (direct) return { itemId: direct.id, name: direct.name, extra: '' };

  for (const [suffix, word] of [
    ['zehen', 'Zehen'],
    ['zehe', 'Zehe'],
  ] as const) {
    if (normalized.endsWith(suffix)) {
      const hit = find(normalized.slice(0, -suffix.length));
      if (hit) return { itemId: hit.id, name: hit.name, extra: word };
    }
  }

  const words = name.trim().split(/\s+/);
  const kept = words.filter((w) => !DESCRIPTORS.has(normalizeItemName(w)));
  if (kept.length === 0 || kept.length === words.length) {
    return { itemId: null, name: displayItemName(name), extra: '' };
  }
  const dropped = words.filter((w) => DESCRIPTORS.has(normalizeItemName(w))).join(' ');
  const hit = find(normalizeItemName(kept.join(' ')));
  if (hit) return { itemId: hit.id, name: hit.name, extra: dropped };
  return { itemId: null, name: displayItemName(kept.join(' ')), extra: dropped };
}

/**
 * Formular-Entwurf aus dem erkannten Rezept. Zutaten werden dem Katalog zugeordnet; steht ein
 * Artikel zweimal im Text (Teig und Soße), wird daraus eine Zutat mit beiden Mengen.
 */
export function draftFromParsed(
  parsed: ParsedRecipe,
  catalog: { id: string; name: string; nameNormalized: string }[],
): RecipeDraft {
  const ingredients: DraftIngredient[] = [];
  for (const p of parsed.ingredients) {
    const resolved = resolveIngredient(p.name, catalog);
    const quantity = [p.quantity, resolved.extra].filter(Boolean).join(' ');
    const normalized = normalizeItemName(resolved.name);
    const existing = ingredients.find(
      (i) =>
        (resolved.itemId !== null && i.itemId === resolved.itemId) ||
        normalizeItemName(i.name) === normalized,
    );
    if (existing) {
      existing.quantity = [existing.quantity, quantity].filter(Boolean).join(' + ');
      continue;
    }
    ingredients.push({
      key: newId(),
      id: null,
      itemId: resolved.itemId,
      name: resolved.name,
      quantity,
      optional: p.optional,
    });
  }
  return {
    title: parsed.title,
    servings: parsed.servings,
    duration: parsed.duration,
    notes: parsed.notes,
    categories: [],
    ingredients,
    steps: parsed.steps.map((text) => ({ key: newId(), id: null, text })),
  };
}
