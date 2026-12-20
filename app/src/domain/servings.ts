/**
 * Portionen umrechnen (P1): Mengen einer Zutat sind freier Text („500 g“, „1 Dose“, „½ TL“,
 * „2–3 Zehen“, „eine Prise“). Umgerechnet wird nur die Zahl am Anfang, der Rest bleibt stehen;
 * ohne Zahl am Anfang bleibt die Menge unverändert.
 */

export const SERVINGS_MIN = 1;
export const SERVINGS_MAX = 20;

/** Portionszahl in die erlaubten Grenzen bringen. */
export function clampServings(n: number): number {
  return Math.min(SERVINGS_MAX, Math.max(SERVINGS_MIN, Math.round(n)));
}

/** Faktor von den Portionen des Rezepts auf die gewünschten; ohne Angabe im Rezept 1. */
export function servingsFactor(recipeServings: number | null, wanted: number | null): number {
  if (!recipeServings || recipeServings <= 0 || !wanted) return 1;
  return wanted / recipeServings;
}

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 1 / 2,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅛': 1 / 8,
};
const UNICODE = Object.keys(UNICODE_FRACTIONS).join('');

// Eine Zahl: „1 1/2“, „1½“, „½“, „1/2“, „1.000“ (Tausenderpunkt), „1,5“, „2“.
const NUMBER = `(?:\\d+\\s+\\d+/\\d+|\\d+\\s*[${UNICODE}]|[${UNICODE}]|\\d+/\\d+|\\d{1,3}(?:\\.\\d{3})+(?!\\d)|\\d+(?:[.,]\\d+)?)`;
const LEADING = new RegExp(`^(${NUMBER})(?:(\\s*[-–]\\s*)(${NUMBER}))?`);

type Parsed = { value: number; fraction: boolean };

function parseNumber(text: string): Parsed {
  const t = text.trim();
  let m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(t);
  if (m) return { value: Number(m[1]) + Number(m[2]) / Number(m[3]), fraction: true };
  m = new RegExp(`^(\\d*)\\s*([${UNICODE}])$`).exec(t);
  if (m) return { value: Number(m[1] || 0) + UNICODE_FRACTIONS[m[2]], fraction: true };
  m = /^(\d+)\/(\d+)$/.exec(t);
  if (m) return { value: Number(m[1]) / Number(m[2]), fraction: true };
  if (/^\d{1,3}(?:\.\d{3})+$/.test(t))
    return { value: Number(t.replace(/\./g, '')), fraction: false };
  return { value: Number(t.replace(',', '.')), fraction: false };
}

/** Als Bruch, wenn das Original ein Bruch war: nächstliegender Halber, Drittel oder Viertel. */
function formatFraction(value: number): string {
  let best = {
    whole: Math.round(value),
    num: 0,
    den: 1,
    error: Math.abs(value - Math.round(value)),
  };
  for (const den of [2, 3, 4]) {
    const total = Math.round(value * den);
    const error = Math.abs(value - total / den);
    if (total > 0 && error < best.error - 1e-9) {
      best = { whole: Math.floor(total / den), num: total % den, den, error };
    }
  }
  if (best.num === 0) return String(Math.max(best.whole, 1));
  const fraction = `${best.num}/${best.den}`;
  return best.whole > 0 ? `${best.whole} ${fraction}` : fraction;
}

/**
 * Als Dezimalzahl, so gerundet, wie man in der Küche abmisst: ab 100 auf Zehner (333 g → 330 g),
 * ab 10 auf ganze Zahlen, darunter eine Nachkommastelle (1,5 Dose). Nie 0.
 */
function formatDecimal(value: number): string {
  let rounded: number;
  if (value >= 100) rounded = Math.round(value / 10) * 10;
  else if (value >= 10) rounded = Math.round(value);
  else rounded = Math.max(Math.round(value * 10) / 10, 0.1);
  return String(rounded).replace('.', ',');
}

function format(parsed: Parsed, factor: number): string {
  const value = parsed.value * factor;
  return parsed.fraction ? formatFraction(value) : formatDecimal(value);
}

/** Rechnet die Menge mit `factor` um; ohne Zahl am Anfang (oder Faktor 1) unverändert. */
export function scaleQuantity(quantity: string | null, factor: number): string | null {
  if (quantity === null || factor === 1) return quantity;
  const text = quantity.trim();
  const match = LEADING.exec(text);
  if (!match) return quantity;
  const from = parseNumber(match[1]);
  if (!(from.value > 0)) return quantity;
  let scaled = format(from, factor);
  if (match[3]) {
    const to = parseNumber(match[3]);
    scaled += `${match[2].trim() === '-' ? '–' : match[2].trim()}${format(to, factor)}`;
  }
  return scaled + text.slice(match[0].length);
}
