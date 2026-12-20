/**
 * Essensplanung auf der lokalen Datenbank: Lesen (reaktiv) und Schreiben (Transaktion + Outbox).
 * Regeln und Datumslogik stehen in src/domain/mealPlan.ts.
 */
import { and, eq, gte, isNull, lte } from 'drizzle-orm';
import { useMemo } from 'react';

import { newId } from '@/domain/ids';
import type { Meal } from '@/domain/mealPlan';

import { db } from './client';
import { useLiveRows } from './live';
import { insertWithOutbox, updateWithOutbox } from './outbox';
import { mealPlanEntry, recipe } from './schema';
import type { Actor } from './shopping';

export type PlanEntry = {
  id: string;
  date: string;
  meal: Meal;
  createdAt: string;
  recipeId: string | null;
  freeText: string | null;
  leftoversOfId: string | null;
  /** Geplante Portionen; null = wie im Rezept. */
  servings: number | null;
  /** Portionen laut Rezept; null = keine Angabe (dann lässt sich nichts umrechnen). */
  recipeServings: number | null;
  /** Titel des Rezepts (auch eines gelöschten); null bei Freitext. */
  recipeTitle: string | null;
  recipeDeleted: boolean;
};

/**
 * Planeinträge von `from` bis `to` (je einschließlich) mit Rezepttitel. Aktualisiert sich auch,
 * wenn ein Rezept umbenannt oder gelöscht wird.
 */
export function usePlanEntries(householdId: string, from: string, to: string): PlanEntry[] {
  const rows = useLiveRows(
    db
      .select({
        id: mealPlanEntry.id,
        date: mealPlanEntry.date,
        meal: mealPlanEntry.meal,
        createdAt: mealPlanEntry.createdAt,
        recipeId: mealPlanEntry.recipeId,
        freeText: mealPlanEntry.freeText,
        leftoversOfId: mealPlanEntry.leftoversOfId,
        servings: mealPlanEntry.servings,
        recipeServings: recipe.servings,
        recipeTitle: recipe.title,
        recipeDeletedAt: recipe.deletedAt,
      })
      .from(mealPlanEntry)
      .leftJoin(recipe, eq(recipe.id, mealPlanEntry.recipeId))
      .where(
        and(
          eq(mealPlanEntry.householdId, householdId),
          isNull(mealPlanEntry.deletedAt),
          gte(mealPlanEntry.date, from),
          lte(mealPlanEntry.date, to),
        ),
      ),
    [mealPlanEntry, recipe],
    `${householdId}:${from}:${to}`,
  );
  return useMemo(
    () =>
      rows.map(({ recipeDeletedAt, ...row }) => ({
        ...row,
        recipeDeleted: recipeDeletedAt !== null,
      })),
    [rows],
  );
}

export type PlanContent = { recipeId: string } | { freeText: string };

/**
 * Trägt ein Rezept oder einen (schon bereinigten) Freitext für Tag und Mahlzeit ein. Mit
 * `leftoversOfId` ist es ein Reste-Eintrag zu diesem Eintrag (P2): gleicher Inhalt, keine Einkäufe.
 * `servings` null = Portionen wie im Rezept.
 */
export function addPlanEntry(
  actor: Actor,
  date: string,
  meal: Meal,
  content: PlanContent,
  leftoversOfId: string | null = null,
  servings: number | null = null,
): string {
  const id = newId();
  db.transaction((tx) => {
    const now = new Date().toISOString();
    insertWithOutbox(
      tx,
      mealPlanEntry,
      [
        {
          id,
          householdId: actor.householdId,
          date,
          meal,
          recipeId: 'recipeId' in content ? content.recipeId : null,
          freeText: 'freeText' in content ? content.freeText : null,
          leftoversOfId,
          servings,
          createdAt: now,
          updatedAt: now,
          updatedBy: actor.userId,
        },
      ],
      now,
    );
  });
  return id;
}

/** Verschiebt einen Eintrag auf einen anderen Tag bzw. eine andere Mahlzeit. */
export function movePlanEntry(id: string, date: string, meal: Meal): void {
  db.transaction((tx) => {
    const now = new Date().toISOString();
    updateWithOutbox(tx, mealPlanEntry, id, { date, meal }, now);
  });
}

/** Setzt die geplanten Portionen eines Eintrags (null = wie im Rezept). */
export function setPlanServings(id: string, servings: number | null): void {
  db.transaction((tx) => {
    const now = new Date().toISOString();
    updateWithOutbox(tx, mealPlanEntry, id, { servings }, now);
  });
}

/**
 * Entfernt einen Eintrag (`deleted_at`) samt seiner Reste – ohne das Kochen gibt es keine Reste.
 * Gibt alle entfernten IDs zurück; Rückgängig über `restorePlanEntries`.
 */
export function removePlanEntry(id: string): string[] {
  return db.transaction((tx) => {
    const now = new Date().toISOString();
    const leftovers = tx
      .select({ id: mealPlanEntry.id })
      .from(mealPlanEntry)
      .where(and(eq(mealPlanEntry.leftoversOfId, id), isNull(mealPlanEntry.deletedAt)))
      .all()
      .map((row) => row.id);
    const ids = [id, ...leftovers];
    for (const entryId of ids) {
      updateWithOutbox(tx, mealPlanEntry, entryId, { deletedAt: now }, now);
    }
    return ids;
  });
}

export function restorePlanEntries(ids: string[]): void {
  db.transaction((tx) => {
    const now = new Date().toISOString();
    for (const id of ids) updateWithOutbox(tx, mealPlanEntry, id, { deletedAt: null }, now);
  });
}
