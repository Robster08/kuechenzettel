import { parseAiList, type ParsedListItem } from '@/domain/listImport';
import { parseAiRecipe } from '@/domain/recipeImport';
import type { ParsedRecipe } from '@/domain/recipeText';

import { supabase } from './supabase';

/** Wie lange die App auf die KI wartet, bevor sie auf die einfache Erkennung zurückfällt. */
const TIMEOUT_MS = 60_000;

/** Eingabe für den KI-Import: Text oder ein Bild (Screenshot) als Base64 – siehe `readImage`. */
export type AiSource = { text: string } | { image: { data: string; mimeType: string } };

function sourceBody(source: AiSource) {
  return 'text' in source
    ? { text: source.text }
    : { image: { data: source.image.data, mime_type: source.image.mimeType } };
}

/**
 * Rezepttext über die Edge Function `recipe-import` erkennen lassen (M3b Schritt 2). Mitgeschickt
 * werden nur die Artikelnamen des Katalogs, damit die KI Zutaten vorhandenen Artikeln zuordnen
 * kann. Wirft bei jedem Fehler (offline, nicht eingerichtet, Zeitüberschreitung, unerwartete
 * Antwort) – der Aufrufer fällt dann auf den Parser zurück.
 */
export async function importRecipeWithAi(
  source: AiSource,
  catalogNames: string[],
): Promise<ParsedRecipe> {
  if (!supabase) throw new Error('Supabase ist nicht eingerichtet');
  const { data, error } = await supabase.functions.invoke<{ recipe?: unknown }>('recipe-import', {
    body: { ...sourceBody(source), catalog: catalogNames },
    timeout: TIMEOUT_MS,
  });
  if (error) throw error;
  const recipe = parseAiRecipe(data?.recipe);
  if (!recipe) throw new Error('Unerwartete Antwort von recipe-import');
  return recipe;
}

/**
 * Einkaufsliste aus Text über dieselbe Edge Function erkennen (kind 'list'). Wirft bei jedem
 * Fehler – der Aufrufer fällt dann auf `parseListText` zurück.
 */
export async function importListWithAi(
  source: AiSource,
  catalogNames: string[],
): Promise<ParsedListItem[]> {
  if (!supabase) throw new Error('Supabase ist nicht eingerichtet');
  const { data, error } = await supabase.functions.invoke<{ list?: unknown }>('recipe-import', {
    body: { ...sourceBody(source), catalog: catalogNames, kind: 'list' },
    timeout: TIMEOUT_MS,
  });
  if (error) throw error;
  const items = parseAiList(data?.list);
  if (!items) throw new Error('Unerwartete Antwort von recipe-import (Liste)');
  return items;
}
