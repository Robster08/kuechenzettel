/**
 * Kassenbon mit dem Einkauf abgleichen: welcher Artikel steckt hinter einem Bon-Namen, was war
 * abgehakt, was kam spontan dazu, was fehlt auf dem Bon. Ergebnis ist ein Vorschlag, gespeichert
 * wird erst nach der Bestätigung (src/db/receipts.ts).
 */
import { displayItemName, normalizeItemName } from './names';
import { addQuantities, type ReceiptLine } from './receipt';
import { resolveIngredient } from './recipeText';

type CatalogItem = { id: string; name: string; nameNormalized: string };

/** Eine Zeile der Prüfansicht. */
export type ReceiptEntry = ReceiptLine & {
  /** Katalogartikel; null = neuer Artikel mit `name` vom Bon. */
  itemId: string | null;
  name: string;
  selected: boolean;
  /** Nur ein Vorschlag: erst ansehen, dann übernehmen. */
  doubtful?: boolean;
};

const MAX_QUANTITY = 120;
/** Grenze der Spalte `purchase.receipt_names`. */
const MAX_RECEIPT_NAMES = 2000;

/** Eigenmarken von Kaufland am Anfang („K.“, „KLC “, „KBio.“) und Packungsgrößen am Ende. */
const BRAND = /^(?:K\.(?:Prem\.)?|K(?:LC|Bio|Gold|Pur)[. ])\s*/;
const PACK_AND_AFTER = /\s*(?:\d+\s?x\s?)?\d+(?:,\d+)?\s?(?:kg|g|ml|l)(?![a-zäöüß0-9]).*$/i;

/**
 * Längster Artikelname, der als eigenes Wort im Bon-Namen steht („Gurken St“ → Gurke). Teile
 * zusammengesetzter Wörter zählen nicht: Fleischsalat ist kein Salat. Auch so nur ein Vorschlag –
 * „Kartoffel Gnocchi“ sind keine Kartoffeln.
 */
function containedItem(receiptName: string, catalog: CatalogItem[]): CatalogItem | undefined {
  const words = (text: string) => ` ${normalizeItemName(text).replace(/[^a-zäöüß]+/g, ' ')} `;
  const on = words(receiptName);
  let best: CatalogItem | undefined;
  for (const item of catalog) {
    // Einzahl und Mehrzahl gelten gleich: „Kartoffeln“ ↔ „Kartoffel“.
    const singular = words(item.name).trim().replace(/n$/, '');
    if (singular.length < 3 || !(on.includes(` ${singular} `) || on.includes(` ${singular}n `))) {
      continue;
    }
    if (!best || item.nameNormalized.length > best.nameNormalized.length) best = item;
  }
  return best;
}

/**
 * Zuordnung in dieser Reihenfolge: Artikel vom letzten Bon mit demselben Namen (`known`) → gleicher
 * Name im Katalog → Artikel als Wort im Bon-Namen → neuer Artikel mit dem Namen vom Bon.
 * Vorausgewählt sind nur die ersten beiden; den Rest bestätigt jemand, denn die App merkt es sich.
 */
export function matchReceipt(
  lines: ReceiptLine[],
  catalog: CatalogItem[],
  known: Map<string, string>,
): ReceiptEntry[] {
  const byId = new Map(catalog.map((i) => [i.id, i]));
  return lines.map((line) => {
    const plain = line.receiptName.replace(BRAND, '').replace(PACK_AND_AFTER, '').trim();
    // Anders als im Rezept ist ein Beiwort hier ein anderes Produkt: „getrocknete Tomaten“ sind
    // keine „Tomaten“. Nur ein Treffer ohne weggelassene Wörter (`extra`) ist sicher.
    const resolved = resolveIngredient(plain, catalog);
    const sure =
      byId.get(known.get(line.receiptName) ?? '') ??
      (resolved.extra ? undefined : byId.get(resolved.itemId ?? ''));
    if (sure) return { ...line, itemId: sure.id, name: sure.name, selected: true };
    const guess = containedItem(line.receiptName, catalog);
    return {
      ...line,
      itemId: guess?.id ?? null,
      name: guess?.name ?? displayItemName(plain || line.receiptName),
      selected: false,
      doubtful: true,
    };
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
