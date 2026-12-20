import { useMemo } from 'react';

import { addPlanIngredientsToList, useWeekIngredients } from '@/db/recipes';
import type { Actor } from '@/db/shopping';
import { ingredientBatches, mergeWeekIngredients, type RecipeToShop } from '@/domain/mealPlan';
import { de } from '@/lib/de';

import { RecipeToListDialog } from './RecipeToListDialog';

type Props = {
  actor: Actor;
  /** Geplante Rezepte mit Portionen in Planreihenfolge (domain `recipesToShop`). */
  toShop: RecipeToShop[];
  onDone: (count: number) => void;
  onDismiss: () => void;
};

/**
 * „Fehlendes für die Woche“ (P1): dasselbe Auswahlblatt wie beim Rezept, eine Zeile je Artikel.
 * Braucht ihn mehr als ein Rezept, stehen alle Spezifikationen da („2 · Lasagne, 1 · Curry“) und
 * landen so auch auf der Liste – Mengen werden auf die geplanten Portionen umgerechnet, aber
 * nicht addiert.
 */
export function WeekToListDialog({ actor, toShop, onDone, onDismiss }: Props) {
  const recipeIds = useMemo(() => [...new Set(toShop.map((r) => r.recipeId))], [toShop]);
  const rows = useWeekIngredients(actor.householdId, recipeIds);
  const items = useMemo(() => mergeWeekIngredients(rows, toShop), [rows, toShop]);

  return (
    <RecipeToListDialog
      title={de.plan.weekToList}
      ingredients={items.map((i) => ({
        id: i.itemId,
        name: i.name,
        quantity: i.notes.join(', '),
        optional: i.optional,
        availability: i.availability,
        onList: i.onList,
      }))}
      onConfirm={(itemIds) =>
        onDone(addPlanIngredientsToList(actor, ingredientBatches(items, itemIds)))
      }
      onDismiss={onDismiss}
    />
  );
}
