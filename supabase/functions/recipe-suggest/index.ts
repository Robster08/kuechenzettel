// „Was koche ich?“ (V3, K2): drei Rezeptvorschläge aus Vorrat und Haushaltsprofil.
// Profil und Vorrat lädt die Funktion selbst mit dem Zugang des Nutzers (RLS) – die App schickt
// nur Haushalt, Datum, einen optionalen Wunsch und schon gezeigte Titel. Gespeichert wird nichts:
// Die App zeigt Vorschläge, übernommen wird erst nach Bestätigung.
// KI: Google Gemini (Interactions API) über das Google-Cloud-Projekt des Haushalts.
import { GoogleGenAI } from '@google/genai';
import { withSupabase } from '@supabase/server';

import {
  buildUserMessage,
  cleanText,
  MAX_BODY,
  MAX_EXCLUDE,
  MAX_OUTPUT_TOKENS,
  MAX_PANTRY,
  MAX_TITLE,
  MAX_WISH,
  type PantryEntry,
  type Profile,
  SUGGEST_SCHEMA,
  SYSTEM_PROMPT,
} from './prompt.ts';

/**
 * Erst das größere Modell (bessere Kombinationen), bei Überlastung oder Zeitüberschreitung einmal
 * das kleinere – Flash ist zu Spitzenzeiten oft überlastet (503).
 */
const MODELS = [
  Deno.env.get('RECIPE_SUGGEST_MODEL') || 'gemini-3.5-flash',
  Deno.env.get('RECIPE_SUGGEST_FALLBACK_MODEL') || 'gemini-3.5-flash-lite',
];
/** Je Versuch höchstens so lange, ohne eingebaute Wiederholungen: Die App wartet 45 s. */
const ATTEMPT_TIMEOUT_MS = 20_000;

/** Supabase-Secret, lokal in supabase/functions/.env. Fehlt er, antwortet die Funktion mit 503. */
const apiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
const gemini = apiKey ? new GoogleGenAI({ apiKey }) : null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Nur die Fehlermeldung loggen – das ganze Fehlerobjekt kann Request-Details enthalten. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : 'unbekannter Fehler';
}

function fail(status: number, code: string): Response {
  return Response.json({ error: code }, { status });
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail(405, 'method_not_allowed');
    if (!gemini) {
      console.error('GEMINI_API_KEY ist nicht gesetzt');
      return fail(503, 'not_configured');
    }

    const raw = await req.text();
    if (raw.length > MAX_BODY) return fail(413, 'body_too_large');
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return fail(400, 'invalid_json');
    }
    const { household_id: householdId, today, wish, exclude } = (body ?? {}) as {
      household_id?: unknown;
      today?: unknown;
      wish?: unknown;
      exclude?: unknown;
    };
    if (typeof householdId !== 'string' || !UUID.test(householdId)) {
      return fail(400, 'invalid_household');
    }
    if (typeof today !== 'string' || !DATE.test(today) || Number.isNaN(Date.parse(today))) {
      return fail(400, 'invalid_date');
    }
    const titles = Array.isArray(exclude)
      ? exclude
        .map((t) => cleanText(t, MAX_TITLE))
        .filter((t): t is string => t !== null)
        .slice(0, MAX_EXCLUDE)
      : [];

    // Mit dem Zugang des Nutzers: RLS liefert nur Zeilen seines Haushalts.
    const [profileResult, pantryResult] = await Promise.all([
      ctx.supabase
        .from('household_profile')
        .select(
          'diet, intolerances, dislikes, favorites, cooking_time_weekday_min, cooking_time_weekend_min, leftovers_wanted',
        )
        .eq('id', householdId)
        .is('deleted_at', null)
        .maybeSingle(),
      ctx.supabase
        .from('pantry_item')
        .select('status, best_before, item:item_id!inner(name, deleted_at, track_in_pantry)')
        .eq('household_id', householdId)
        .is('deleted_at', null)
        .in('status', ['available', 'low'])
        .order('best_before', { ascending: true, nullsFirst: false })
        .limit(MAX_PANTRY),
    ]);
    if (profileResult.error || pantryResult.error) {
      console.error(
        'Daten nicht lesbar',
        profileResult.error?.message ?? '',
        pantryResult.error?.message ?? '',
      );
      return fail(502, 'data_error');
    }
    type PantryRow = {
      status: 'available' | 'low';
      best_before: string | null;
      item: { name: string; deleted_at: string | null; track_in_pantry: boolean } | null;
    };
    const pantry: PantryEntry[] = ((pantryResult.data ?? []) as unknown as PantryRow[])
      .filter((p) => p.item && p.item.deleted_at === null && p.item.track_in_pantry)
      .map((p) => ({
        name: cleanText(p.item?.name, MAX_TITLE) ?? '',
        status: p.status,
        best_before: p.best_before,
      }))
      .filter((p) => p.name !== '');

    const input = buildUserMessage({
      today,
      profile: (profileResult.data as Profile | null) ?? null,
      pantry,
      wish: cleanText(wish, MAX_WISH),
      exclude: titles,
    });

    for (const [attempt, model] of MODELS.entries()) {
      const last = attempt === MODELS.length - 1;
      try {
        const interaction = await gemini.interactions.create(
          {
            model,
            system_instruction: SYSTEM_PROMPT,
            input,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: SUGGEST_SCHEMA,
            },
            // Etwas Nachdenken hilft bei passenden Kombinationen; „low“ hält die Antwort kurz.
            generation_config: { thinking_level: 'low', max_output_tokens: MAX_OUTPUT_TOKENS },
            // Nichts bei Google aufbewahren – die Antwort wird nur einmal gebraucht.
            store: false,
          },
          { timeout: ATTEMPT_TIMEOUT_MS, maxRetries: 0 },
        );

        if (interaction.status !== 'completed') {
          console.error('Gemini-Antwort unvollständig', model, interaction.status);
          if (!last) continue;
          return fail(422, 'incomplete');
        }
        const json = interaction.output_text;
        const result = json ? (JSON.parse(json) as { suggestions?: unknown }) : null;
        if (!result || !Array.isArray(result.suggestions)) {
          if (!last) continue;
          return fail(502, 'no_output');
        }
        return Response.json({ suggestions: result.suggestions.slice(0, 3) });
      } catch (error) {
        const status = (error as { status?: unknown }).status;
        // 402: Guthaben im Google-Projekt aufgebraucht (Vorauszahlung in AI Studio).
        if (status !== undefined && [400, 401, 402, 403].includes(status as number)) {
          console.error(
            'Gemini lehnt die Anfrage ab (Key, Abrechnung oder Modell prüfen)',
            model,
            status,
            describe(error),
          );
          return fail(503, 'not_configured');
        }
        // Überlastet (429/503), Serverfehler oder Zeitüberschreitung: nächstes Modell.
        console.error('Gemini-Fehler', model, status, describe(error));
        if (!last) continue;
        return status === 429 || status === 503 ? fail(429, 'busy') : fail(502, 'upstream_error');
      }
    }
    return fail(502, 'upstream_error');
  }),
};
