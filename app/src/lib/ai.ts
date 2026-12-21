import { FunctionsHttpError } from '@supabase/supabase-js';

import { parseAiList, type ParsedListItem } from '@/domain/listImport';
import { parseAiRecipe } from '@/domain/recipeImport';
import { parseAiSuggestions, type RecipeSuggestion } from '@/domain/recipeSuggest';
import type { ParsedRecipe } from '@/domain/recipeText';

import { supabase } from './supabase';

/** Wie lange die App auf die KI wartet, bevor sie auf die einfache Erkennung zurückfällt. */
const TIMEOUT_MS = 60_000;
/** Vorschläge brauchen meist 10–15 s; danach lieber eine Meldung als ewig warten. */
const SUGGEST_TIMEOUT_MS = 45_000;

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

/** Warum „Was koche ich?“ nicht geklappt hat – für eine verständliche Meldung. */
export type SuggestErrorKind = 'offline' | 'notConfigured' | 'busy' | 'failed';

export class SuggestError extends Error {
  constructor(readonly kind: SuggestErrorKind) {
    super(`recipe-suggest: ${kind}`);
  }
}

/**
 * Drei Rezeptvorschläge aus Vorrat und Haushaltsprofil (Edge Function `recipe-suggest`, V3 K2).
 * Profil und Vorrat liest die Funktion selbst; mit geht nur, was sie nicht kennt: das Datum des
 * Geräts, ein Wunsch und die schon gezeigten Titel. Wirft `SuggestError`.
 */
export async function suggestRecipesWithAi(input: {
  householdId: string;
  today: string;
  wish: string | null;
  exclude: string[];
}): Promise<RecipeSuggestion[]> {
  if (!supabase) throw new SuggestError('notConfigured');
  const { data, error } = await supabase.functions.invoke<{ suggestions?: unknown }>(
    'recipe-suggest',
    {
      body: {
        household_id: input.householdId,
        today: input.today,
        wish: input.wish,
        exclude: input.exclude,
      },
      timeout: SUGGEST_TIMEOUT_MS,
    },
  );
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const status = (error.context as Response | undefined)?.status;
      if (status === 503) throw new SuggestError('notConfigured');
      if (status === 429) throw new SuggestError('busy');
      throw new SuggestError('failed');
    }
    // Netz weg oder Zeitüberschreitung.
    throw new SuggestError('offline');
  }
  const suggestions = parseAiSuggestions(data?.suggestions);
  if (!suggestions || suggestions.length === 0) throw new SuggestError('failed');
  return suggestions;
}
