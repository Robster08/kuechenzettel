/**
 * Essensplanung (V2, P1): Tage der angezeigten Woche, Einträge je Tag und Mahlzeit, Freitext.
 * Datumswerte sind Kalendertage `JJJJ-MM-TT` in lokaler Zeit (wie die Spalte `date`).
 */
import { toIsoDate } from './pantry';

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
