import type { ParsedRecipe } from '@/domain/recipeText';

/**
 * Übergabe eines Rezeptvorschlags („Was koche ich?“) an das Rezeptformular – wie bei geteilten
 * Inhalten kein Routen-Parameter, weil Rezepte lang sein können. Das Formular holt ihn beim
 * Öffnen ab; danach ist er weg.
 */
let pending: ParsedRecipe | null = null;

export function setPendingRecipe(recipe: ParsedRecipe) {
  pending = recipe;
}

export function takePendingRecipe(): ParsedRecipe | null {
  const recipe = pending;
  pending = null;
  return recipe;
}
