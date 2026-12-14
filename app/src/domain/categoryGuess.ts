import { normalizeItemName } from './names';

/**
 * Stichwortliste zum Raten der Kategorie neuer Artikel (B1), je Kategorie-Schlüssel aus den
 * Startdaten. Normalisiert (ae/oe/ue/ss). Verglichen wird mit dem Wortende, weil im Deutschen
 * das letzte Glied eines zusammengesetzten Worts bestimmt, was es ist: „Basmatireis“ → „reis“.
 */
export const CATEGORY_KEYWORDS: Record<string, string[]> = {
  produce: [
    'apfel',
    'aepfel',
    'birne',
    'birnen',
    'banane',
    'bananen',
    'kiwi',
    'mango',
    'ananas',
    'melone',
    'beeren',
    'kirschen',
    'pflaumen',
    'zitrone',
    'limette',
    'limetten',
    'salat',
    'kohl',
    'gemuese',
    'obst',
    'kraeuter',
    'zwiebel',
    'zwiebeln',
    'kartoffel',
    'kartoffeln',
    'tomate',
    'tomaten',
    'gurke',
    'gurken',
    'paprika',
    'karotte',
    'karotten',
    'moehre',
    'moehren',
    'radieschen',
    'spargel',
    'kuerbis',
    'aubergine',
    'sellerie',
    'fenchel',
    'minze',
    'dill',
    'schnittlauch',
    'koriander',
    'rosmarin',
    'thymian',
    'champignons',
    'pilze',
    'lauch',
    'knoblauch',
    'ingwer',
  ],
  bakery: [
    'brot',
    'broetchen',
    'baguette',
    'croissant',
    'croissants',
    'brezel',
    'brezeln',
    'kuchen',
    'toast',
    'semmel',
    'semmeln',
    'ciabatta',
    'wraps',
    'tortillas',
  ],
  dairy: [
    'milch',
    'joghurt',
    'quark',
    'sahne',
    'butter',
    'skyr',
    'kefir',
    'schmand',
    'eier',
    'pudding',
    'creme fraiche',
    'mozzarella',
    'feta',
    'frischkaese',
  ],
  cheese_cold_cuts: [
    'kaese',
    'wurst',
    'schinken',
    'salami',
    'aufschnitt',
    'mortadella',
    'brie',
    'camembert',
    'gouda',
    'emmentaler',
    'cheddar',
    'parmesan',
    'hummus',
  ],
  meat_fish: [
    'fleisch',
    'fisch',
    'haehnchen',
    'huhn',
    'pute',
    'putenbrust',
    'rind',
    'schwein',
    'steak',
    'schnitzel',
    'filet',
    'hack',
    'lachs',
    'garnelen',
    'shrimps',
    'wuerstchen',
    'bratwurst',
    'speck',
    'kotelett',
    'gulasch',
    'forelle',
    'tofu',
  ],
  frozen: ['pommes', 'pizza', 'eis', 'speiseeis', 'fischstaebchen'],
  staples: [
    'nudeln',
    'pasta',
    'spaghetti',
    'penne',
    'fusilli',
    'lasagne',
    'reis',
    'couscous',
    'bulgur',
    'quinoa',
    'linsen',
    'bohnen',
    'kichererbsen',
    'konserve',
    'mais',
    'bruehe',
    'flocken',
    'muesli',
    'cornflakes',
    'tomatenmark',
  ],
  baking_spices: [
    'mehl',
    'zucker',
    'backpulver',
    'hefe',
    'oel',
    'essig',
    'salz',
    'pfeffer',
    'gewuerz',
    'pulver',
    'senf',
    'ketchup',
    'mayonnaise',
    'mayo',
    'sauce',
    'sosse',
    'honig',
    'curry',
    'zimt',
    'vanille',
    'staerke',
    'sirup',
  ],
  breakfast_sweets: [
    'kaffee',
    'tee',
    'kakao',
    'marmelade',
    'konfituere',
    'schokolade',
    'keks',
    'kekse',
    'gummibaerchen',
    'chips',
    'nuesse',
    'riegel',
    'bonbons',
    'pralinen',
    'cracker',
    'salzstangen',
    'popcorn',
  ],
  drinks: [
    'wasser',
    'saft',
    'limo',
    'limonade',
    'cola',
    'bier',
    'wein',
    'sekt',
    'schorle',
    'sprudel',
    'drink',
    'eistee',
    'smoothie',
    'spezi',
    'radler',
  ],
  toiletries: [
    'shampoo',
    'duschgel',
    'seife',
    'deo',
    'zahnpasta',
    'zahnbuerste',
    'creme',
    'lotion',
    'rasierer',
    'pflaster',
    'tampons',
    'binden',
    'wattestaebchen',
    'wattepads',
    'taschentuecher',
    'toilettenpapier',
    'klopapier',
    'spuelung',
    'kondome',
  ],
  household: [
    'reiniger',
    'spuelmittel',
    'waschmittel',
    'tabs',
    'folie',
    'beutel',
    'papier',
    'schwamm',
    'schwaemme',
    'batterien',
    'gluehbirne',
    'gluehbirnen',
    'kerzen',
    'kuechenrolle',
    'entkalker',
    'weichspueler',
    'servietten',
  ],
};

/** Ein Artikel aus dem Katalog als Vorbild: Name, Kategorie und Standard-Lagerort. */
export type CatalogEntry = {
  nameNormalized: string;
  categoryId: string | null;
  defaultLocationId: string | null;
};

export type CategoryGuess = { categoryId: string | null; locationId: string | null };

/** Passt `candidate` als Ende von `name`? Ganz gleich, oder als Wortende mit mind. 3 Zeichen. */
function suffixLength(name: string, candidate: string): number {
  if (name === candidate) return candidate.length;
  return candidate.length >= 3 && name.endsWith(candidate) ? candidate.length : 0;
}

/**
 * Rät Kategorie und Standard-Lagerort eines neuen Artikels.
 *
 * 1. Vorbilder: bestehende Artikel, deren Name das Ende des neuen Namens bildet
 *    („Kirschtomaten“ → „Tomaten“). Sie spiegeln auch nachträglich geänderte Kategorien.
 * 2. Stichwortliste (`CATEGORY_KEYWORDS`), Lagerort dann der häufigste der Kategorie.
 * Der längste Treffer gewinnt, bei Gleichstand das Vorbild. „tk …“/„tiefkühl…“ ist immer Tiefkühl.
 * `keywordCategoryIds` ordnet Schlüssel der Stichwortliste den Kategorien des Haushalts zu
 * (fehlt eine, z. B. gelöscht, wird ihr Stichwort ignoriert).
 */
export function guessCategory(
  name: string,
  catalog: CatalogEntry[],
  keywordCategoryIds: Record<string, string | null>,
): CategoryGuess {
  const normalized = normalizeItemName(name);
  const none: CategoryGuess = { categoryId: null, locationId: null };
  if (!normalized) return none;

  let best: { length: number; categoryId: string; locationId: string | null } | null = null;
  for (const entry of catalog) {
    if (!entry.categoryId) continue;
    const length = suffixLength(normalized, entry.nameNormalized);
    if (length > (best?.length ?? 0)) {
      best = { length, categoryId: entry.categoryId, locationId: entry.defaultLocationId };
    }
  }

  const frozenPrefix = /^(tk[ -]|tiefkuehl)/.test(normalized);
  for (const [key, words] of Object.entries(CATEGORY_KEYWORDS)) {
    const categoryId = keywordCategoryIds[key];
    if (!categoryId) continue;
    const length = frozenPrefix
      ? key === 'frozen'
        ? normalized.length
        : 0
      : Math.max(0, ...words.map((w) => suffixLength(normalized, w)));
    if (length > (best?.length ?? 0)) {
      best = { length, categoryId, locationId: commonLocation(catalog, categoryId) };
    }
  }
  return best ? { categoryId: best.categoryId, locationId: best.locationId } : none;
}

/** Häufigster Standard-Lagerort unter den Artikeln einer Kategorie (oder null). */
function commonLocation(catalog: CatalogEntry[], categoryId: string): string | null {
  const counts = new Map<string, number>();
  for (const e of catalog) {
    if (e.categoryId === categoryId && e.defaultLocationId) {
      counts.set(e.defaultLocationId, (counts.get(e.defaultLocationId) ?? 0) + 1);
    }
  }
  let top: string | null = null;
  let topCount = 0;
  for (const [id, n] of counts) {
    if (n > topCount) [top, topCount] = [id, n];
  }
  return top;
}
