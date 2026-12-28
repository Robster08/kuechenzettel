/**
 * Kassenbon mit dem Einkauf abgleichen: welcher Artikel steckt hinter einem Bon-Namen, was war
 * abgehakt, was kam spontan dazu, was fehlt auf dem Bon. Ergebnis ist ein Vorschlag, gespeichert
 * wird erst nach der Bestätigung (src/db/receipts.ts).
 */
import { displayItemName, normalizeItemName } from './names';
import { addQuantities, type ReceiptLine } from './receipt';
import { resolveIngredient } from './recipeText';
import type { PantryStatus, ShoppingState } from './shopping';

type CatalogItem = { id: string; name: string; nameNormalized: string };

/** Vorschlag der KI zu einem Bon-Namen; `once` = nichts, was man regelmäßig nachkauft. */
export type ReceiptGuess = { name: string; once: boolean };

/** Eine Zeile der Prüfansicht. */
export type ReceiptEntry = ReceiptLine & {
  /** Katalogartikel; null = neuer Artikel mit `name` vom Bon. */
  itemId: string | null;
  name: string;
  selected: boolean;
  /** Nur ein Vorschlag: erst ansehen, dann übernehmen. */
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
    const { i, n, once } = entry as Record<string, unknown>;
    if (typeof i !== 'number' || typeof n !== 'string') return null;
    const receiptName = receiptNames[i - 1];
    const name = n.trim();
    // Leer = die KI weiß es nicht; dann gilt die Zuordnung ohne KI.
    if (receiptName === undefined || !name || name.length > MAX_NAME) continue;
    guesses.set(receiptName, { name, once: once === true });
  }
  return guesses;
}

/** Eigenmarken von Kaufland am Anfang („K.“, „KLC “, „KBio.“) und Packungsgrößen am Ende. */
const BRAND = /^(?:K\.(?:Prem\.)?|K(?:LC|Bio|Gold|Pur)[. ])\s*/;
const PACK_AND_AFTER = /\s*(?:\d+\s?x\s?)?\d+(?:,\d+)?\s?(?:kg|g|ml|l)(?![a-zäöüß0-9]).*$/i;

/**
 * Längster Artikelname, der als eigenes Wort im Bon-Namen steht („Limetten St“ → Limette). Teile
 * zusammengesetzter Wörter zählen nicht: Fleischsalat ist kein Salat. Auch so nur ein Vorschlag –
 * „Karotten Kuchen“ sind keine Karotten.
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
 * Haben Bon-Name und Vorschlag ein Stück Text gemeinsam (vier Buchstaben, bei kurzen Namen den
 * ganzen)? „Magerquark“ → „Quark“ ja, „Abk. Rot.Cuv.“ → „Apfelsaft“ nein. Bei Kürzeln rät die KI –
 * und eine falsche Zuordnung würde sich die App merken.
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

/** Bon-Name ohne Eigenmarke und Packungsgröße. */
function plainName(receiptName: string): string {
  return receiptName.replace(BRAND, '').replace(PACK_AND_AFTER, '').trim() || receiptName;
}

/**
 * Katalogartikel mit genau diesem Namen. Anders als im Rezept ist ein Beiwort hier ein anderes
 * Produkt: „getrocknete Tomaten“ sind keine „Tomaten“.
 */
function exactItem(name: string, catalog: CatalogItem[]): CatalogItem | undefined {
  const resolved = resolveIngredient(name, catalog);
  return resolved.extra ? undefined : catalog.find((i) => i.id === resolved.itemId);
}

/** Ohne KI sicher: Artikel vom letzten Bon mit demselben Namen (`known`), sonst gleicher Name. */
function sureItem(receiptName: string, catalog: CatalogItem[], known: Map<string, string>) {
  const id = known.get(receiptName);
  return catalog.find((i) => i.id === id) ?? exactItem(plainName(receiptName), catalog);
}

/** Bon-Namen, die ohne KI unklar sind – nur nach ihnen wird gefragt (jede Zeile kostet Geld). */
export function unknownNames(
  lines: ReceiptLine[],
  catalog: CatalogItem[],
  known: Map<string, string>,
): string[] {
  return lines.map((l) => l.receiptName).filter((n) => !sureItem(n, catalog, known));
}

/**
 * Zuordnung in dieser Reihenfolge: sicher ohne KI (`sureItem`) → Vorschlag der KI → Artikel als
 * Wort im Bon-Namen → neuer Artikel mit dem Namen vom Bon. Vorausgewählt ist, was sicher ist oder
 * von der KI kommt und dem Bon-Namen ähnelt; den Rest bestätigt jemand, denn die App merkt es sich.
 */
export function matchReceipt(
  lines: ReceiptLine[],
  catalog: CatalogItem[],
  known: Map<string, string>,
  guesses: Map<string, ReceiptGuess> = new Map(),
): ReceiptEntry[] {
  return lines.map((line) => {
    const sure = sureItem(line.receiptName, catalog, known);
    if (sure) return { ...line, itemId: sure.id, name: sure.name, selected: true };
    const ai = guesses.get(line.receiptName);
    if (ai) {
      const item = exactItem(ai.name, catalog);
      const name = item?.name ?? displayItemName(ai.name);
      const doubtful = !looksAlike(line.receiptName, name);
      return { ...line, itemId: item?.id ?? null, name, selected: !ai.once && !doubtful, doubtful };
    }
    const contained = containedItem(line.receiptName, catalog);
    return {
      ...line,
      itemId: contained?.id ?? null,
      name: contained?.name ?? displayItemName(plainName(line.receiptName)),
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
  /** Bon, von dem der Preis stammt; null = noch keiner. */
  receiptId: string | null;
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
  /** Bezahlt in Cent. */
  priceCents: number;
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
      existing.priceCents += e.priceCents;
    } else {
      purchases.set(key, {
        itemId: e.itemId,
        name: e.name,
        quantity: e.quantity.slice(0, MAX_QUANTITY),
        receiptNames: [e.receiptName],
        priceCents: e.priceCents,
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
 * Welcher vorhandene Kauf Menge und Preis vom Bon bekommt: der von einem früheren Import desselben
 * Bons (dann wird nur überschrieben, nichts doppelt angelegt), sonst einer ohne Bon. Käufe eines
 * anderen Bons bleiben, wie sie sind – zweimal am Tag Milch sind zwei Käufe. Null = neuer Kauf.
 */
export function purchaseForReceipt(
  bought: BoughtItem[],
  receiptNames: string[],
  receiptId: string,
): string | null {
  const same =
    bought.find((b) => b.receiptId === receiptId) ??
    // Vor den Preisen abgeglichen: Den Bon verraten nur die Namen.
    bought.find(
      (b) =>
        b.receiptId === null &&
        splitReceiptNames(b.receiptNames).some((name) => receiptNames.includes(name)),
    );
  return (same ?? bought.find((b) => b.receiptNames === null))?.purchaseId ?? null;
}

/** Zeitstempel vergleichen: lokal „…Z“ mit Millisekunden, vom Server „…+00:00“ mit Mikrosekunden. */
function isAfter(a: string, b: string): boolean {
  return Date.parse(a.replace(/(\.\d{3})\d+/, '$1')) > Date.parse(b);
}

/** Erledigt der Bon den Listeneintrag? Nur offene; nach dem Kauf Geändertes bleibt offen. */
export function receiptFinishesEntry(
  entry: { state: ShoppingState; updatedAt: string } | undefined,
  purchasedAt: string,
): boolean {
  return entry?.state === 'open' && !isAfter(entry.updatedAt, purchasedAt);
}

/** Kommt der Kauf in den Vorrat? Nicht, wenn der Eintrag seit dem Kauf schon angefasst wurde. */
export function receiptStocksPantry(
  pantry: { updatedAt: string } | undefined,
  purchasedAt: string,
): boolean {
  return !pantry || !isAfter(pantry.updatedAt, purchasedAt);
}

/** Abgehakt, aber nicht gekauft: Erledigtes wieder auf die Liste, „da“ im Vorrat wird „leer“. */
export function putBackEffect(
  state: ShoppingState | undefined,
  status: PantryStatus | undefined,
): { reopen: boolean; emptyPantry: boolean } {
  return { reopen: state === 'done', emptyPantry: status === 'available' };
}
