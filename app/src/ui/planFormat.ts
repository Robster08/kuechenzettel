import type { PlanEntry } from '@/db/mealPlan';
import { relativeDay, shortDate, weekday, type Meal } from '@/domain/mealPlan';
import { de } from '@/lib/de';

/** „Heute · So 20.12.“ bzw. „Mo 21.12.“ */
export function dayLabel(date: string, today: Date): string {
  const relative = relativeDay(date, today);
  return de.plan.dayTitle(
    relative ? de.plan.relative[relative] : null,
    de.plan.weekdays[weekday(date)],
    shortDate(date),
  );
}

/** Kurz für Hinweise und Chips: „Morgen“ bzw. „Mo 21.12.“, mit Mahlzeit „Mo 21.12. Abend“. */
export function shortDayLabel(date: string, today: Date, meal?: Meal): string {
  const relative = relativeDay(date, today);
  const day = relative
    ? de.plan.relative[relative]
    : `${de.plan.weekdays[weekday(date)]} ${shortDate(date)}`;
  return meal ? `${day} ${de.plan.meals[meal]}` : day;
}

/** Anzeigename eines Planeintrags: Rezepttitel oder Freitext, bei Resten „Reste: …“. */
export function planEntryTitle(entry: PlanEntry): string {
  const title = entry.recipeTitle ?? entry.freeText ?? '';
  return entry.leftoversOfId ? de.plan.leftoversLabel(title) : title;
}
