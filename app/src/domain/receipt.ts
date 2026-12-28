/**
 * Digitaler Kassenbon: aus den Textzeilen des PDFs werden Positionen mit Menge. Erprobt mit den
 * Bons der Kaufland-App. Markt, Karten- und Zahlungsdaten werden nicht übernommen – nur
 * Kaufzeitpunkt, Summe, Produktnamen, Mengen und Preise verlassen diese Funktion.
 */
import { formatNote, parseQuantity } from './quantity';

export type ReceiptLine = {
  /** Produktname, wie er auf dem Bon steht („K.Schlagsahne“) – daran wird er wiedererkannt. */
  receiptName: string;
  quantity: string;
  /** Bezahlt in Cent, Rabatt auf dieses Produkt abgezogen. */
  priceCents: number;
};

export type Receipt = {
  /** Kaufzeitpunkt (ISO). */
  purchasedAt: string;
  /** Je Produktname eine Zeile; mehrfach gescannte sind zusammengefasst. */
  lines: ReceiptLine[];
  /** Bezahlte Summe in Cent, nach allen Rabatten. */
  totalCents: number;
  /** Ergeben die gelesenen Beträge die gedruckte Summe? Sonst fehlt vermutlich etwas. */
  complete: boolean;
};

const MAX_LINES = 300;
const MAX_RECEIPT_NAME = 80;

const AMOUNT = String.raw`\d{1,3}(?:\.\d{3})*,\d{2}`;
/** „Rosinenbrötchen 2 * 0,75 1,50 B“, „Mortadella 0,222 kg 3,53 B“, „2 * 0,65 1,30 B“, „Mehl 1,99 B“. */
const POSITION = new RegExp(
  String.raw`^(.*?)\s*(?:(\d+) \* ${AMOUNT}|(\d+,\d{3}) kg)?\s*(${AMOUNT}) [A-Z]$`,
);
/** Rabatte und Leergut-Rückgabe: zählen zur Summe, sind aber keine Ware. */
const DEDUCTION = new RegExp(String.raw`^.*?(-${AMOUNT})(?: [A-Z])?$`);
const TOTAL = new RegExp(String.raw`^(?:Zwischensumme|Summe)\s+(${AMOUNT})$`, 'i');
/** Endsumme – anders als die Zwischensumme nach der Rabattaktion. */
const FINAL_TOTAL = new RegExp(String.raw`^Summe\s+(${AMOUNT})$`, 'i');
const DEPOSIT = /^(?:pfand|leergut)/i;
const DATE = /Datum:?\s*(\d{2})\.(\d{2})\.(\d{2}|\d{4})\s+(?:Zeit:\s*)?(\d{2}):(\d{2})/i;

/** Null, wenn das kein Bon in bekannter Form ist (keine Positionen, keine Summe, kein Datum). */
export function parseReceipt(textLines: string[]): Receipt | null {
  const start = textLines.findIndex((l) => /^Preis EUR$/i.test(l));
  const end = textLines.findIndex((l, i) => i > start && TOTAL.test(l));
  const date = textLines.map((l) => DATE.exec(l)).find(Boolean);
  if (start < 0 || end < 0 || !date) return null;

  const lines: ReceiptLine[] = [];
  let sum = 0;
  let unread = 0;
  /** Lange Namen stehen allein in einer Zeile, Menge und Preis in der nächsten. */
  let pendingName = '';
  for (const text of textLines.slice(start + 1, end)) {
    const deduction = DEDUCTION.exec(text);
    if (deduction) {
      const amount = cents(deduction[1]);
      sum += amount;
      // Rabatt steht unter seinem Produkt. Leergut gehört zu keinem und bleibt außen vor.
      const last = lines.at(-1);
      if (last && !pendingName && !/pfand|leergut/i.test(text) && last.priceCents + amount >= 0) {
        last.priceCents += amount;
      }
      continue;
    }
    const m = POSITION.exec(text);
    if (!m) {
      // Hinweise wie „Sie sparen 30% oder 1,26 EUR!“ gehören zu keiner Position.
      if (/^Sie sparen\b/i.test(text)) continue;
      if (pendingName) unread++;
      pendingName = text;
      continue;
    }
    const name = (m[1] || pendingName).slice(0, MAX_RECEIPT_NAME).trim();
    if (!name || (m[1] && pendingName)) unread++;
    pendingName = '';
    const priceCents = cents(m[4]);
    sum += priceCents;
    if (!name || DEPOSIT.test(name)) continue;
    lines.push({ receiptName: name, quantity: quantityOf(name, m[2], m[3]), priceCents });
  }
  if (pendingName) unread++;
  if (lines.length === 0) return null;

  const [, day, month, year, hour, minute] = date;
  const purchasedAt = new Date(
    Number(year.length === 2 ? `20${year}` : year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  );
  if (Number.isNaN(purchasedAt.getTime())) return null;
  const subtotal = cents(TOTAL.exec(textLines[end])?.[1] ?? '');
  const final = textLines
    .slice(end)
    .map((l) => FINAL_TOTAL.exec(l))
    .find(Boolean);
  return {
    purchasedAt: purchasedAt.toISOString(),
    lines: mergeSameName(lines).slice(0, MAX_LINES),
    totalCents: final ? cents(final[1]) : subtotal,
    complete: unread === 0 && sum === subtotal,
  };
}

function cents(amount: string): number {
  return Number(amount.replace(/[.,]/g, ''));
}

/** Betrag für die Anzeige: 1234 → „12,34 €“. */
export function formatCents(value: number): string {
  const euros = String(Math.floor(value / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
  return `${euros},${String(value % 100).padStart(2, '0')} €`;
}

/** Packungsgröße im Namen: „Rucola 125g St“, „Kidneybohn.3x255ml“, „Pink Lady2kg“. */
const PACK = /(?:(\d+)\s?x\s?)?(\d+(?:,\d+)?)\s?(kg|g|ml|l)(?![a-zäöüß0-9])/i;

function quantityOf(name: string, count?: string, kilos?: string): string {
  if (kilos) {
    const grams = Math.round(Number(kilos.replace(',', '.')) * 1000);
    return grams < 1000 ? `${grams} g` : `${kilos.replace(/0+$/, '').replace(/,$/, '')} kg`;
  }
  const pack = PACK.exec(name);
  if (!pack) return `${count ?? 1} Stück`;
  const factors = [count, pack[1]].filter((f) => f && f !== '1');
  return [...factors, `${pack[2]} ${pack[3].toLowerCase()}`].join(' × ');
}

/** Mengen zusammenzählen: gleiche Einheit wird addiert, sonst „2 × 150 g + 1 Stück“. */
export function addQuantities(a: string, b: string): string {
  if (!a || !b) return a || b;
  const left = parseQuantity(a);
  const right = parseQuantity(b);
  if (
    left.quantity &&
    right.quantity &&
    !left.rest &&
    !right.rest &&
    left.quantity.unit === right.quantity.unit
  ) {
    const total =
      Number(left.quantity.amount.replace(',', '.')) +
      Number(right.quantity.amount.replace(',', '.'));
    const amount = String(Math.round(total * 1000) / 1000).replace('.', ',');
    return formatNote({ amount, unit: left.quantity.unit }, null) ?? '';
  }
  return `${a} + ${b}`;
}

function mergeSameName(lines: ReceiptLine[]): ReceiptLine[] {
  const merged = new Map<string, ReceiptLine>();
  for (const line of lines) {
    const existing = merged.get(line.receiptName);
    if (existing) {
      existing.quantity = addQuantities(existing.quantity, line.quantity);
      existing.priceCents += line.priceCents;
    } else {
      merged.set(line.receiptName, { ...line });
    }
  }
  return [...merged.values()];
}
