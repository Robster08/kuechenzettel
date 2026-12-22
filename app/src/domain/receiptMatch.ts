/**
 * Kassenbon mit dem Einkauf abgleichen: welcher Artikel steckt hinter einem Bon-Namen, was war
 * abgehakt, was kam spontan dazu, was fehlt auf dem Bon. Ergebnis ist ein Vorschlag, gespeichert
 * wird erst nach der Bestätigung (src/db/receipts.ts).
 */
import { displayItemName, normalizeItemName } from './names';
import { addQuantities, type ReceiptLine } from './receipt';
import { resolveIngredient } from './recipeText';

type CatalogItem = { id: string; name: string; nameNormalized: string };

/** Vorschlag der KI zu einem Bon-Namen; `name` leer = unklar. */
export type ReceiptGuess = { name: string; household: boolean };

/** Eine Zeile der Prüfansicht. */
export type ReceiptEntry = ReceiptLine & {
  /** Katalogartikel; null = neuer Artikel mit `name` (leer = noch nicht zugeordnet). */
  itemId: string | null;
  name: string;
  selected: boolean;
  /** Vorschlag der KI, der dem Bon-Namen nicht ähnelt: erst ansehen, dann übernehmen. */
  doubtful?: boolean;
};

const MAX_NAME = 80;
const MAX_QUANTITY = 120;
/** Grenze der Spalte `purchase.receipt_names`. */
const MAX_RECEIPT_NAMES = 2000;

/** Antwort der Edge Function (kind 'receipt') prüfen; null, wenn die Form nicht stimmt. */
export function parseAiReceipt(
  value: unknown,
  receiptNames: string[],
): Map<string, ReceiptGuess> | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = (value as Record<string, unknown>).items;
  if (!Array.isArray(raw)) return null;
  const guesses = new Map<string, ReceiptGuess>();
  for (const entry of raw as unknown[]) {
    if (typeof entry !== 'object' || entry === null) return null;
    const { index, name, household } = entry as Record<string, unknown>;
    if (typeof index !== 'number' || typeof name !== 'string') return null;
    const receiptName = receiptNames[index - 1];
    if (receiptName === undefined || name.trim().length > MAX_NAME) continue;
    guesses.set(receiptName, { name: name.trim(), household: household !== false });
  }
  return guesses;
}

/** Eigenmarken von Kaufland am Anfang („K.“, „KLC “, „KBio.“) und Packungsgrößen am Ende. */
const BRAND = /^(?:K\.(?:Prem\.)?|K(?:LC|Bio|Gold|Pur)[. ])\s*/;
const PACK_AND_AFTER = /\s*(?:\d+\s?x\s?)?\d+(?:,\d+)?\s?(?:kg|g|ml|l)(?![a-zäöüß0-9]).*$/i;

/**
 * Haben Bon-Name und Vorschlag ein Stück Text gemeinsam (vier Buchstaben, bei kurzen Namen den
 * ganzen)? „Magerquark“ → „Quark“ ja, „Abk. Rot.Cuv.“ → „Apfelsaft“ nein. Gerade das
 * Ersatzmodell der KI rät bei Kürzeln – und eine falsche Zuordnung würde sich die App merken.
 */
function looksAlike(receiptName: string, name: string): boolean {
  const on = normalizeItemName(receiptName);
  const guess = normalizeItemName(name);
  const length = Math.min(4, guess.length);
  for (let i = 0; i + length <= guess.length; i++) {
    if (on.includes(guess.slice(i, i + length))) return true;
  }
  return false;
}

/**
 * Zuordnung in dieser Reihenfolge: Artikel vom letzten Bon mit demselben Namen (`known`) → KI →
 * gleicher Name im Katalog. Vorausgewählt ist nur, was glaubhaft zugeordnet ist und zum Haushalt
 * gehört; der Rest wartet darauf, dass jemand ihn ansieht.
 */
export function matchReceipt(
  lines: ReceiptLine[],
  catalog: CatalogItem[],
  known: Map<string, string>,
  guesses: Map<string, ReceiptGuess>,
): ReceiptEntry[] {
  const byId = new Map(catalog.map((i) => [i.id, i]));
  return lines.map((line) => {
    const remembered = byId.get(known.get(line.receiptName) ?? '');
    if (remembered) {
      return { ...line, itemId: remembered.id, name: remembered.name, selected: true };
    }
    const guess = guesses.get(line.receiptName);
    if (guess?.name) {
      // Anders als im Rezept ist ein Beiwort hier ein anderes Produkt: „getrocknete Tomaten“ sind
      // keine „Tomaten“. Nur ein Treffer ohne weggelassene Wörter zählt.
      const resolved = resolveIngredient(guess.name, catalog);
      const itemId = resolved.extra ? null : resolved.itemId;
      const name = itemId ? resolved.name : displayItemName(guess.name);
      const doubtful = !looksAlike(line.receiptName, name);
      return { ...line, itemId, name, selected: guess.household && !doubtful, doubtful };
    }
    const plain = line.receiptName.replace(BRAND, '').replace(PACK_AND_AFTER, '').trim();
    const resolved = resolveIngredient(plain, catalog);
    return resolved.itemId
      ? { ...line, itemId: resolved.itemId, name: resolved.name, selected: true }
      : { ...line, itemId: null, name: '', selected: false };
  });
}

/** Ein abgehakter Kauf aus dem Zeitraum des Bons. */
export type BoughtItem = {
  purchaseId: string;
  itemId: string;
  itemName: string;
  /** Schon mit einem Bon abgeglichen (dann null = nein). */
  receiptNames: string | null;
};

/**
 * Welche Käufe zu diesem Bon gehören können: ab Beginn des Einkaufstags bis 24 Stunden nach dem
 * Bezahlen – manche haken im Laden ab, manche erst beim Auspacken.
 */
export function purchaseWindow(purchasedAt: string): { from: string; to: string } {
  const paid = new Date(purchasedAt);
  const from = new Date(paid.getFullYear(), paid.getMonth(), paid.getDate());
  return {
    from: from.toISOString(),
    to: new Date(paid.getTime() + 24 * 60 * 60 * 1000).toISOString(),
  };
}

/** Abgehakt, aber weder auf diesem noch auf einem anderen Bon: vielleicht nicht gekauft. */
export function notOnReceipt(entries: ReceiptEntry[], bought: BoughtItem[]): BoughtItem[] {
  const onReceipt = new Set(entries.map((e) => e.itemId));
  return bought.filter((b) => !onReceipt.has(b.itemId) && b.receiptNames === null);
}

/** Was gespeichert wird: je Artikel ein Kauf, auch wenn mehrere Bon-Zeilen dazugehören. */
export type ReceiptPurchase = {
  itemId: string | null;
  name: string;
  quantity: string;
  receiptNames: string[];
};

/** Ausgewählte Zeilen je Artikel zusammenfassen („Raclette“ aus zwei Sorten → eine Menge). */
export function purchasesFromEntries(entries: ReceiptEntry[]): ReceiptPurchase[] {
  const purchases = new Map<string, ReceiptPurchase>();
  for (const e of entries) {
    if (!e.selected || !e.name.trim()) continue;
    const key = e.itemId ?? `neu:${normalizeItemName(e.name)}`;
    const existing = purchases.get(key);
    if (existing) {
      existing.quantity = addQuantities(existing.quantity, e.quantity).slice(0, MAX_QUANTITY);
      existing.receiptNames.push(e.receiptName);
    } else {
      purchases.set(key, {
        itemId: e.itemId,
        name: e.name,
        quantity: e.quantity.slice(0, MAX_QUANTITY),
        receiptNames: [e.receiptName],
      });
    }
  }
  return [...purchases.values()];
}

/** Bon-Namen für die Spalte `receipt_names` (einer je Zeile, ganze Namen bis zur Grenze). */
export function joinReceiptNames(names: string[]): string {
  let text = '';
  for (const name of names) {
    const next = text ? `${text}\n${name}` : name;
    if (next.length > MAX_RECEIPT_NAMES) break;
    text = next;
  }
  return text;
}

export function splitReceiptNames(value: string | null): string[] {
  return value ? value.split('\n') : [];
}

/**
 * Welcher vorhandene Kauf die Menge vom Bon bekommt: der von einem früheren Import desselben Bons
 * (dann wird nur überschrieben, nichts doppelt angelegt), sonst einer ohne Bon. Null = neuer Kauf.
 */
export function purchaseForReceipt(bought: BoughtItem[], receiptNames: string[]): string | null {
  const same = bought.find((b) =>
    splitReceiptNames(b.receiptNames).some((name) => receiptNames.includes(name)),
  );
  return (same ?? bought.find((b) => b.receiptNames === null))?.purchaseId ?? null;
}
