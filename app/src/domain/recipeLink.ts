/**
 * Rezept aus einer Webseite (V3 Schritt 3, Import aus Link). Die meisten Rezeptseiten (Chefkoch,
 * Eat Smarter, Kitchen Stories, Food-Blogs) haben die Rezeptdaten maschinenlesbar im Seitencode
 * (schema.org/Recipe als JSON-LD) – daraus wird das Rezept ohne KI gelesen. Fehlen sie, liefert
 * `pageText` den lesbaren Text der Seite für den KI-Import. Reine Funktionen; abgerufen wird die
 * Seite in `src/lib/recipeLink.ts`.
 */
import type { RecipeCategory } from './recipeCategories';
import { parseIngredientLine, type ParsedIngredient, type ParsedRecipe } from './recipeText';

/** Höchstens so viel Seitentext geht an die KI (Grenze der Edge Function: 20 000 Zeichen). */
export const MAX_PAGE_TEXT = 15_000;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
  eacute: 'é',
  egrave: 'è',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  deg: '°',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bdquo: '„',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
};

/** HTML-Entities wie `&amp;`, `&#8211;`, `&#x2013;` in Zeichen umwandeln. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const value =
        code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1));
      return Number.isFinite(value) && value > 0 && value <= 0x10ffff
        ? String.fromCodePoint(value)
        : match;
    }
    return NAMED_ENTITIES[code] ?? match;
  });
}

/** Tags entfernen, Entities umwandeln, Leerraum zusammenziehen (Zeilenumbrüche bleiben). */
function plain(value: unknown): string {
  if (typeof value !== 'string') return '';
  return decodeEntities(
    value
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|div|h\d)>/gi, '\n')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function oneLine(value: unknown): string {
  return plain(value).replace(/\s+/g, ' ');
}

// ---------------------------------------------------------------------------
// schema.org/Recipe aus JSON-LD
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

function isType(value: Json, type: string): boolean {
  const t = value['@type'];
  return t === type || (Array.isArray(t) && t.includes(type));
}

/** Erstes Objekt vom Typ Recipe – auch in Listen und `@graph` (WordPress-Plugins). */
function findRecipe(value: unknown): Json | null {
  if (Array.isArray(value)) {
    for (const v of value) {
      const found = findRecipe(v);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Json;
  if (isType(v, 'Recipe')) return v;
  return findRecipe(v['@graph']) ?? findRecipe(v.mainEntity);
}

/** JSON-LD-Blöcke der Seite; kaputte Blöcke werden übergangen. */
function jsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const pattern =
    /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(pattern)) {
    try {
      // Manche Seiten setzen Steuerzeichen (Zeilenumbrüche) roh in Zeichenketten.
      blocks.push(JSON.parse(match[1].trim().replace(/[\u0000-\u001f]+/g, ' ')));
    } catch {
      // Kein gültiges JSON – nächster Block.
    }
  }
  return blocks;
}

/** Minuten aus einer ISO-8601-Dauer („PT1H15M“, „P0DT45M“); 0, wenn unbekannt. */
export function isoMinutes(value: unknown): number {
  if (typeof value !== 'string') return 0;
  const m =
    /^P(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/i.exec(
      value.trim(),
    );
  if (!m) return 0;
  const n = (s: string | undefined) => (s ? Number(s.replace(',', '.')) : 0);
  return Math.round(n(m[1]) * 1440 + n(m[2]) * 60 + n(m[3]) + n(m[4]) / 60);
}

/** Portionen aus `recipeYield`: Zahl, „4“, „4 Portionen“ oder eine Liste davon. */
function servingsOf(value: unknown): string {
  const values = Array.isArray(value) ? value : [value];
  for (const v of values) {
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) return String(v);
    const match = typeof v === 'string' ? /\d+/.exec(v) : null;
    if (match && Number(match[0]) > 0) return String(Number(match[0]));
  }
  return '';
}

/** Schritte aus `recipeInstructions`: Text, Liste, HowToStep, HowToSection (verschachtelt). */
function stepsOf(value: unknown): string[] {
  if (typeof value === 'string') {
    const text = plain(value);
    // Absätze sind Schritte; ohne Leerzeilen jede Zeile.
    const parts = /\n\s*\n/.test(text) ? text.split(/\n\s*\n/) : text.split('\n');
    const steps: string[] = [];
    for (const part of parts.map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
      // Einleitung mit Doppelpunkt („Hinweis der Redaktion:“) gehört zum nächsten Absatz.
      const last = steps.at(-1);
      if (last?.endsWith(':')) steps[steps.length - 1] = `${last} ${part}`;
      else steps.push(part);
    }
    return steps;
  }
  if (Array.isArray(value)) return value.flatMap(stepsOf);
  if (typeof value !== 'object' || value === null) return [];
  const v = value as Json;
  if (v.itemListElement !== undefined) return stepsOf(v.itemListElement);
  return stepsOf(v.text ?? v.name);
}

/** Bekannte Kategorienamen (Kleinschreibung) → eigene Kategorie. Bewusst vorsichtig. */
const CATEGORY_NAMES: [RegExp, RecipeCategory][] = [
  [/frühstück|breakfast|brunch/, 'breakfast'],
  [/hauptgericht|hauptspeise|main course|main dish|^dinner$|abendessen|mittagessen/, 'main'],
  [/nudel|pasta/, 'pasta'],
  [/suppe|eintopf|soup|stew/, 'soup'],
  [/salat|salad/, 'salad'],
  [/beilage|side dish/, 'side'],
  [/snack|fingerfood|vorspeise|appetizer|starter/, 'snack'],
  [/backen|kuchen|brot|gebäck|baking|cake|bread/, 'baking'],
  [/dessert|nachspeise|nachtisch|süßspeise/, 'dessert'],
];

/** Eigene Kategorien aus `recipeCategory` (Text oder Liste); Unbekanntes wird übergangen. */
export function categoriesOf(value: unknown): RecipeCategory[] {
  const names = (Array.isArray(value) ? value : [value])
    .filter((v): v is string => typeof v === 'string')
    .flatMap((v) => v.split(','))
    .map((v) => oneLine(v).toLowerCase())
    .filter(Boolean);
  const found = new Set<RecipeCategory>();
  for (const name of names) {
    for (const [pattern, category] of CATEGORY_NAMES) {
      if (pattern.test(name)) found.add(category);
    }
  }
  return [...found];
}

/**
 * Rezept aus den schema.org-Daten der Seite; null, wenn die Seite keine hat oder darin weder
 * Zutaten noch Schritte stehen. Zutaten zerlegt derselbe Parser wie beim Text-Import, die
 * Zuordnung zum Katalog übernimmt danach `draftFromParsed`.
 */
export function recipeFromHtml(html: string): ParsedRecipe | null {
  let recipe: Json | null = null;
  for (const block of jsonLdBlocks(html)) {
    recipe = findRecipe(block);
    if (recipe) break;
  }
  if (!recipe) return null;

  const rawIngredients = recipe.recipeIngredient ?? recipe.ingredients;
  const ingredients: ParsedIngredient[] = (Array.isArray(rawIngredients) ? rawIngredients : [])
    .map(oneLine)
    // Chefkoch schreibt Pluralendungen in Klammern: „1 Ei(er)“, „2 Zwiebel(n)“.
    .map((line) => line.replace(/(\p{L})\((?:e?n|er|e|s)\)/gu, '$1'))
    // „evtl. Walnüsse“ ist eine optionale Zutat.
    .map((line) => line.replace(/^(?:evtl\.?|eventuell)\s+(.+)$/i, '$1 (optional)'))
    .filter(Boolean)
    .flatMap(parseIngredientLine);
  const steps = stepsOf(recipe.recipeInstructions);
  if (ingredients.length === 0 && steps.length === 0) return null;

  const minutes =
    isoMinutes(recipe.totalTime) || isoMinutes(recipe.prepTime) + isoMinutes(recipe.cookTime);
  return {
    title: oneLine(recipe.name),
    servings: servingsOf(recipe.recipeYield),
    duration: minutes > 0 ? String(minutes) : '',
    ingredients,
    steps,
    notes: '',
    categories: categoriesOf(recipe.recipeCategory),
  };
}

// ---------------------------------------------------------------------------
// Seitentext für die KI
// ---------------------------------------------------------------------------

function metaContent(html: string, name: string): string {
  const pattern = new RegExp(
    `<meta[^>]+(?:property|name)\\s*=\\s*["']${name}["'][^>]*content\\s*=\\s*["']([^"']*)["']` +
      `|<meta[^>]+content\\s*=\\s*["']([^"']*)["'][^>]*(?:property|name)\\s*=\\s*["']${name}["']`,
    'i',
  );
  const match = pattern.exec(html);
  return oneLine(match?.[1] ?? match?.[2] ?? '');
}

/**
 * Lesbarer Text der Seite für den KI-Import, wenn sie keine schema.org-Daten hat: Titel,
 * Beschreibung (bei Instagram steht dort oft die Bildunterschrift) und der Text ohne Skripte,
 * Stile, Navigation und Fußzeile – gekürzt auf `MAX_PAGE_TEXT`.
 */
export function pageText(html: string): string {
  const title =
    metaContent(html, 'og:title') || oneLine(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]);
  const description = metaContent(html, 'og:description') || metaContent(html, 'description');
  const body = plain(
    (/<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html).replace(
      /<(script|style|noscript|svg|nav|header|footer|form|iframe|template)\b[\s\S]*?<\/\1>/gi,
      ' ',
    ),
  )
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
  return [title, description, body].filter(Boolean).join('\n\n').slice(0, MAX_PAGE_TEXT);
}

/** true, wenn die Seite deutsch ist oder keine Sprache angibt (`<html lang="…">`). */
export function isGermanPage(html: string): boolean {
  const lang = /<html[^>]*\slang\s*=\s*["']?([a-z]{2})/i.exec(html)?.[1];
  return !lang || lang.toLowerCase() === 'de';
}

/**
 * Erkanntes Rezept als Text – für die KI, wenn die Seite nicht deutsch ist (übersetzen,
 * Einheiten umrechnen). Kompakter und genauer als der ganze Seitentext.
 */
export function recipeAsText(recipe: ParsedRecipe): string {
  const ingredients = recipe.ingredients.map((i) =>
    [i.quantity, i.name, i.optional ? '(optional)' : ''].filter(Boolean).join(' '),
  );
  return [
    recipe.title,
    recipe.servings ? `Servings: ${recipe.servings}` : '',
    recipe.duration ? `Total time: ${recipe.duration} min` : '',
    `Ingredients:\n${ingredients.join('\n')}`,
    `Instructions:\n${recipe.steps.map((s, n) => `${n + 1}. ${s}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, MAX_PAGE_TEXT);
}
