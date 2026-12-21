/**
 * „Was koche ich?“ (V3, K2): Antwort der Edge Function `recipe-suggest` prüfen und auswerten.
 * Ein Vorschlag ist ein Rezept wie beim KI-Import plus eine kurze Begründung; übernommen wird er
 * erst nach Bestätigung (Rezeptformular oder Einplanen).
 */
import { parseAiRecipe, isEmptyRecipe } from './recipeImport';
import {
  ingredientAvailability,
  isMissing,
  type DraftIngredient,
  type IngredientAvailability,
} from './recipes';
import type { ParsedRecipe } from './recipeText';
import type { PantryStatus } from './shopping';

export type RecipeSuggestion = { recipe: ParsedRecipe; reason: string };

/** Höchstlänge des Wunschs (wie `MAX_WISH` der Edge Function). */
export const SUGGEST_WISH_MAX = 200;

/**
 * Vorschläge aus der Antwort; unbrauchbare einzelne Vorschläge fallen weg. null, wenn die Antwort
 * gar nicht die erwartete Form hat.
 */
export function parseAiSuggestions(value: unknown): RecipeSuggestion[] | null {
  if (!Array.isArray(value)) return null;
  const suggestions: RecipeSuggestion[] = [];
  for (const raw of value) {
    const recipe = parseAiRecipe(raw);
    if (!recipe || isEmptyRecipe(recipe) || !recipe.title) continue;
    const reason = (raw as { reason?: unknown }).reason;
    suggestions.push({ recipe, reason: typeof reason === 'string' ? reason.trim() : '' });
  }
  return suggestions;
}

/** Was die App über einen Artikel weiß: im Vorrat geführt? Status, falls im Vorrat. */
export type ItemStock = { trackInPantry: boolean; status: PantryStatus | null };

/**
 * Zutaten eines Vorschlags, die zum Kochen fehlen – wie in der Rezept-Übersicht: knapp, leer oder
 * nicht im Vorrat; dazu Zutaten, die es im Haushalt noch gar nicht gibt. Optionale und nicht im
 * Vorrat geführte Artikel (z. B. Salz) zählen nicht.
 */
export function missingIngredients(
  ingredients: Pick<DraftIngredient, 'itemId' | 'name' | 'optional'>[],
  stock: ReadonlyMap<string, ItemStock>,
): string[] {
  return ingredients
    .filter((i) => {
      if (i.optional) return false;
      if (i.itemId === null) return true;
      const s = stock.get(i.itemId);
      const availability: IngredientAvailability = s
        ? ingredientAvailability(s.trackInPantry, s.status)
        : 'unknown';
      return isMissing(availability);
    })
    .map((i) => i.name);
}
