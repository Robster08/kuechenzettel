/**
 * Mengenangaben auf der Einkaufsliste („2 Stück“, „500 g“, „1,5 l“).
 * Gespeichert wird die Menge als Teil der Spezifikation (`shopping_item.note`) – so bleiben
 * Datenmodell und Abgleich unverändert, und Freitext („Bio“) daneben bleibt möglich.
 */
import { normalizeItemName } from './names';

/** Einheiten, so wie sie in der Spezifikation stehen. */
export const UNITS = ['Stück', 'g', 'kg', 'ml', 'l', 'Packung'] as const;
export type Unit = (typeof UNITS)[number];

/** Schnellwahl je Einheit – ein Tipp statt Tippen. */
export const PRESETS: Record<Unit, string[]> = {
  Stück: ['1', '2', '3', '4', '6', '10'],
  g: ['100', '200', '250', '500'],
  kg: ['1', '1,5', '2', '2,5'],
  ml: ['200', '250', '500'],
  l: ['1', '1,5', '2', '6'],
  Packung: ['1', '2', '3', '4'],
};

/** Schreibweisen, die beim Lesen einer Spezifikation als Einheit erkannt werden. */
const UNIT_ALIASES: Record<string, Unit> = {
  stück: 'Stück',
  stk: 'Stück',
  'stk.': 'Stück',
  st: 'Stück',
  'st.': 'Stück',
  g: 'g',
  gramm: 'g',
  kg: 'kg',
  kilo: 'kg',
  ml: 'ml',
  l: 'l',
  liter: 'l',
  packung: 'Packung',
  packungen: 'Packung',
  pck: 'Packung',
  'pck.': 'Packung',
  pkg: 'Packung',
};

export type Quantity = { amount: string; unit: Unit };

/**
 * Zerlegt eine Spezifikation in Menge und Rest: „500 g Bio“ → 500 g + „Bio“, „2l“ → 2 l.
 * Ohne erkennbare Menge am Anfang ist alles Rest.
 */
export function parseQuantity(note: string | null): {
  quantity: Quantity | null;
  rest: string | null;
} {
  const text = (note ?? '').trim();
  const match = /^(\d+(?:[.,]\d+)?)\s*([^\s\d]+)?(?:\s+(.*))?$/.exec(text);
  if (match) {
    const unit = match[2] ? UNIT_ALIASES[match[2].toLowerCase()] : 'Stück';
    if (unit) {
      return {
        quantity: { amount: match[1].replace('.', ','), unit },
        rest: match[3]?.trim() || null,
      };
    }
  }
  return { quantity: null, rest: text || null };
}

/** Setzt Menge und Rest wieder zu einer Spezifikation zusammen (null = keine). */
export function formatNote(quantity: Quantity | null, rest: string | null): string | null {
  const parts = [quantity ? `${quantity.amount} ${quantity.unit}` : null, rest?.trim() || null];
  const note = parts.filter(Boolean).join(' ');
  return note || null;
}

/** Ist das eine brauchbare Mengenzahl („2“, „1,5“, „0.5“)? */
export function isValidAmount(amount: string): boolean {
  return /^\d+(?:[.,]\d+)?$/.test(amount.trim()) && Number(amount.replace(',', '.')) > 0;
}

/** Stichwörter im Artikelnamen → typische Einheit (Teilwort genügt: „Orangensaft“ → l). */
const NAME_HINTS: [string, Unit][] = [
  ['hackfleisch', 'g'],
  ['milch', 'l'],
  ['saft', 'l'],
  ['wasser', 'l'],
  ['sprudel', 'l'],
  ['cola', 'l'],
  ['limo', 'l'],
  ['bier', 'l'],
  ['wein', 'l'],
  ['sahne', 'ml'],
  ['kartoffel', 'kg'],
  ['mehl', 'kg'],
  ['zucker', 'kg'],
  ['nudeln', 'g'],
  ['reis', 'g'],
  ['kaese', 'g'],
  ['wurst', 'g'],
  ['schinken', 'g'],
  ['aufschnitt', 'g'],
];

/** Stichwörter im Kategorienamen → typische Einheit. */
const CATEGORY_HINTS: [string, Unit][] = [
  ['getraenke', 'l'],
  ['fleisch', 'g'],
  ['kaese', 'g'],
  ['aufschnitt', 'g'],
];

/**
 * Vorgeschlagene Einheit für einen Artikel: zuletzt benutzte (gemerkt), sonst geraten aus
 * Artikelname, dann Kategorie, sonst „Stück“.
 */
export function suggestUnit(
  itemName: string,
  categoryName: string | null,
  remembered: Unit | null,
): Unit {
  if (remembered) return remembered;
  const name = normalizeItemName(itemName);
  const byName = NAME_HINTS.find(([hint]) => name.includes(hint));
  if (byName) return byName[1];
  const category = normalizeItemName(categoryName ?? '');
  const byCategory = CATEGORY_HINTS.find(([hint]) => category.includes(hint));
  return byCategory ? byCategory[1] : 'Stück';
}
