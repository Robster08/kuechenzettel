import type { ParsedIngredient, ParsedRecipe } from './recipeText';

/**
 * Antwort der Edge Function `recipe-import` (M3b Schritt 2) prüfen und in dieselbe Form bringen
 * wie der Parser aus Schritt 1 – danach übernimmt `draftFromParsed` die Zuordnung zum Katalog.
 * Die KI liefert Zahlen (0 = unbekannt); das Formular arbeitet mit Text.
 * Gibt null zurück, wenn die Antwort nicht die erwartete Form hat.
 */
export function parseAiRecipe(value: unknown): ParsedRecipe | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.title !== 'string' ||
    typeof v.notes !== 'string' ||
    !Array.isArray(v.ingredients) ||
    !Array.isArray(v.steps)
  ) {
    return null;
  }

  const ingredients: ParsedIngredient[] = [];
  for (const raw of v.ingredients as unknown[]) {
    if (typeof raw !== 'object' || raw === null) return null;
    const i = raw as Record<string, unknown>;
    if (typeof i.name !== 'string') return null;
    const name = i.name.trim();
    if (!name) continue;
    ingredients.push({
      name,
      quantity: typeof i.quantity === 'string' ? i.quantity.trim() : '',
      optional: i.optional === true,
    });
  }

  const steps = (v.steps as unknown[])
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    title: v.title.trim(),
    servings: wholeNumberText(v.servings),
    duration: wholeNumberText(v.duration_minutes),
    ingredients,
    steps,
    notes: v.notes.trim(),
  };
}

/** true, wenn nichts Brauchbares erkannt wurde (kein Titel, keine Zutaten, keine Schritte). */
export function isEmptyRecipe(recipe: ParsedRecipe): boolean {
  return !recipe.title && recipe.ingredients.length === 0 && recipe.steps.length === 0;
}

function wholeNumberText(value: unknown): string {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? String(value) : '';
}
