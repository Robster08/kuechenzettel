/**
 * Essensplanung (V2, P1): Tage der angezeigten Woche, Einträge je Tag und Mahlzeit, Freitext.
 * Datumswerte sind Kalendertage `JJJJ-MM-TT` in lokaler Zeit (wie die Spalte `date`).
 */
import { toIsoDate } from './pantry';
import { recipeNote, type IngredientAvailability } from './recipes';
import { scaleQuantity, servingsFactor } from './servings';

export type Meal = 'lunch' | 'dinner';
export const MEALS: Meal[] = ['lunch', 'dinner'];

/** Tage, die der Plan auf einmal zeigt (ab heute bzw. ab dem Start der geblätterten Woche). */
export const PLAN_DAYS = 7;

/** Freitext wie in der Datenbank begrenzt (Prüfregel in der Migration). */
export const FREE_TEXT_MAX = 200;

function parseIsoDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Kalendertag plus/minus `days` Tage (Sommerzeit egal, weil über Datum statt Millisekunden). */
export function addDays(date: string, days: number): string {
  const d = parseIsoDate(date);
  return toIsoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}

/** Die Tage der angezeigten Woche: ab heute, verschoben um `weekOffset` Wochen. */
export function planDays(today: Date, weekOffset: number): string[] {
  const start = addDays(toIsoDate(today), weekOffset * PLAN_DAYS);
  return Array.from({ length: PLAN_DAYS }, (_, i) => addDays(start, i));
}

/** Wochentag 0 = Sonntag … 6 = Samstag (wie `Date.getDay`). */
export function weekday(date: string): number {
  return parseIsoDate(date).getDay();
}

/** „20.12.“ – ohne Jahr, der Plan zeigt nur wenige Wochen. */
export function shortDate(date: string): string {
  const [, m, d] = date.split('-');
  return `${d}.${m}.`;
}

/** Heute, morgen, gestern – sonst null. */
export function relativeDay(date: string, today: Date): 'today' | 'tomorrow' | 'yesterday' | null {
  const todayIso = toIsoDate(today);
  if (date === todayIso) return 'today';
  if (date === addDays(todayIso, 1)) return 'tomorrow';
  if (date === addDays(todayIso, -1)) return 'yesterday';
  return null;
}

/** Freitext für einen Eintrag: getrimmt und gekürzt; leer → null (dann nicht speichern). */
export function cleanFreeText(input: string): string | null {
  const text = input.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, FREE_TEXT_MAX) : null;
}

export type PlanEntryBase = {
  id: string;
  date: string;
  meal: Meal;
  createdAt: string;
};

export type DayPlan<T> = { date: string; lunch: T[]; dinner: T[] };

/**
 * Einträge nach Tag und Mahlzeit, für jeden der angezeigten Tage (auch leere). Innerhalb einer
 * Mahlzeit in der Reihenfolge des Eintragens; Einträge außerhalb der Tage fallen weg.
 */
export function groupPlan<T extends PlanEntryBase>(entries: T[], days: string[]): DayPlan<T>[] {
  const byDay = new Map<string, DayPlan<T>>(
    days.map((date) => [date, { date, lunch: [], dinner: [] }]),
  );
  const sorted = [...entries].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
  for (const entry of sorted) byDay.get(entry.date)?.[entry.meal].push(entry);
  return [...byDay.values()];
}

/** Mahlzeiten-Zeitpunkt: Tag plus Mittag/Abend. */
export type PlanSlot = { date: string; meal: Meal };

/** Liegt `a` zeitlich nach `b`? (Abend nach Mittag desselben Tages.) */
export function isAfterSlot(a: PlanSlot, b: PlanSlot): boolean {
  if (a.date !== b.date) return a.date > b.date;
  return MEALS.indexOf(a.meal) > MEALS.indexOf(b.meal);
}

/** Reste-Vorschlag (P2): am Folgetag zur selben Mahlzeit. */
export function leftoversDefaultSlot(cooked: PlanSlot): PlanSlot {
  return { date: addDays(cooked.date, 1), meal: cooked.meal };
}

/** Tage, die für Reste zur Wahl stehen: ab dem Kochtag zwei Wochen. */
export function leftoversDays(cookedDate: string): string[] {
  return Array.from({ length: 2 * PLAN_DAYS }, (_, i) => addDays(cookedDate, i));
}

// ---------------------------------------------------------------------------
// Fehlendes für die Woche (P1)
// ---------------------------------------------------------------------------

type ShoppableEntry = PlanEntryBase & {
  recipeId: string | null;
  leftoversOfId: string | null;
  recipeDeleted: boolean;
  /** Geplante Portionen; null = wie im Rezept. */
  servings: number | null;
};

/** Ein Rezept mit den Portionen, für die eingekauft wird (null = wie im Rezept). */
export type RecipeToShop = { recipeId: string; servings: number | null };

/**
 * Rezepte, deren Zutaten „Fehlendes für die Woche“ anbietet: geplante Rezepte ab `fromDate`, in
 * der Reihenfolge des Plans. Dasselbe Rezept mit denselben Portionen zählt einmal, mit anderen
 * Portionen ein weiteres Mal. Reste (P2), Freitext und gelöschte Rezepte erzeugen keine
 * Einkäufe; vergangene Tage auch nicht.
 */
export function recipesToShop(entries: ShoppableEntry[], fromDate: string): RecipeToShop[] {
  const sorted = entries
    .filter((e) => e.recipeId && !e.leftoversOfId && !e.recipeDeleted && e.date >= fromDate)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal) ||
        a.createdAt.localeCompare(b.createdAt),
    );
  const seen = new Set<string>();
  const result: RecipeToShop[] = [];
  for (const e of sorted) {
    const key = `${e.recipeId}:${e.servings ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ recipeId: e.recipeId!, servings: e.servings });
  }
  return result;
}

/** Eine Zutat eines geplanten Rezepts, wie die Datenbank sie liefert. */
export type WeekIngredientRow = {
  ingredientId: string;
  recipeId: string;
  recipeTitle: string;
  recipeServings: number | null;
  itemId: string;
  name: string;
  quantity: string | null;
  optional: boolean;
  availability: IngredientAvailability;
  onList: boolean;
};

/** Welche Zutat eines Rezepts mit welchem Faktor auf die Liste kommt. */
export type IngredientUse = { recipeId: string; ingredientId: string; factor: number };

/** Ein Artikel im Auswahlblatt – zusammengefasst über alle Rezepte, die ihn brauchen. */
export type WeekShoppingItem = {
  itemId: string;
  name: string;
  /** Spezifikationen je Rezept („750 g · Lasagne“), umgerechnet, ohne Mengen zu addieren. */
  notes: string[];
  /** Nur optional, wenn er in allen Rezepten optional ist. */
  optional: boolean;
  availability: IngredientAvailability;
  onList: boolean;
  uses: IngredientUse[];
};

/**
 * Fasst die Zutaten der Woche je Artikel zusammen: Reihenfolge wie die Rezepte im Plan
 * (`toShop`), innerhalb eines Rezepts wie dort. Mengen werden auf die geplanten Portionen
 * umgerechnet.
 */
export function mergeWeekIngredients(
  rows: WeekIngredientRow[],
  toShop: RecipeToShop[],
): WeekShoppingItem[] {
  const byRecipe = new Map<string, WeekIngredientRow[]>();
  for (const r of rows) {
    const list = byRecipe.get(r.recipeId);
    if (list) list.push(r);
    else byRecipe.set(r.recipeId, [r]);
  }
  const byItem = new Map<string, WeekShoppingItem>();
  for (const shop of toShop) {
    for (const r of byRecipe.get(shop.recipeId) ?? []) {
      const factor = servingsFactor(r.recipeServings, shop.servings);
      const note = recipeNote(scaleQuantity(r.quantity, factor), r.recipeTitle);
      const use = { recipeId: r.recipeId, ingredientId: r.ingredientId, factor };
      const existing = byItem.get(r.itemId);
      if (existing) {
        if (!existing.notes.includes(note)) existing.notes.push(note);
        existing.optional = existing.optional && r.optional;
        existing.uses.push(use);
      } else {
        byItem.set(r.itemId, {
          itemId: r.itemId,
          name: r.name,
          notes: [note],
          optional: r.optional,
          availability: r.availability,
          onList: r.onList,
          uses: [use],
        });
      }
    }
  }
  return [...byItem.values()];
}

/** Ein Rezept mit Faktor und den gewählten Zutaten – so kommt es auf die Liste. */
export type RecipeListBatch = { recipeId: string; factor: number; ingredientIds: string[] };

/** Gewählte Artikel → Zutaten je Rezept und Faktor (in der Reihenfolge des Plans). */
export function ingredientBatches(items: WeekShoppingItem[], itemIds: string[]): RecipeListBatch[] {
  const wanted = new Set(itemIds);
  const batches = new Map<string, RecipeListBatch>();
  for (const it of items) {
    if (!wanted.has(it.itemId)) continue;
    for (const use of it.uses) {
      const key = `${use.recipeId}:${use.factor}`;
      const batch = batches.get(key);
      if (batch) batch.ingredientIds.push(use.ingredientId);
      else
        batches.set(key, {
          recipeId: use.recipeId,
          factor: use.factor,
          ingredientIds: [use.ingredientId],
        });
    }
  }
  return [...batches.values()];
}
