import { parseAiRecipe } from '@/domain/recipeImport';
import type { ParsedRecipe } from '@/domain/recipeText';

import { supabase } from './supabase';

/** Wie lange die App auf die KI wartet, bevor sie auf die einfache Erkennung zurückfällt. */
const TIMEOUT_MS = 60_000;

/**
 * Rezepttext über die Edge Function `recipe-import` erkennen lassen (M3b Schritt 2). Mitgeschickt
 * werden nur die Artikelnamen des Katalogs, damit die KI Zutaten vorhandenen Artikeln zuordnen
 * kann. Wirft bei jedem Fehler (offline, nicht eingerichtet, Zeitüberschreitung, unerwartete
 * Antwort) – der Aufrufer fällt dann auf den Parser zurück.
 */
export async function importRecipeWithAi(
  text: string,
  catalogNames: string[],
): Promise<ParsedRecipe> {
  if (!supabase) throw new Error('Supabase ist nicht eingerichtet');
  const { data, error } = await supabase.functions.invoke<{ recipe?: unknown }>('recipe-import', {
    body: { text, catalog: catalogNames },
    timeout: TIMEOUT_MS,
  });
  if (error) throw error;
  const recipe = parseAiRecipe(data?.recipe);
  if (!recipe) throw new Error('Unerwartete Antwort von recipe-import');
  return recipe;
}
