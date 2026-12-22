// Import mit KI (M3b Schritt 2): Text oder Bild (Screenshot, M3b Schritt 3) + Artikelnamen des
// Katalogs → strukturierter Entwurf.
// kind 'recipe' (Standard) → Rezept fürs Formular; kind 'list' → Artikel für die Einkaufsliste.
// kind 'receipt' → Produktnamen vom Kassenbon den Artikeln des Katalogs zuordnen (nur Text).
// Gespeichert wird nichts – die App zeigt nur einen Vorschlag, der Nutzer prüft und bestätigt.
// Aufruf nur mit gültiger Anmeldung (verify_jwt der Plattform + withSupabase).
// KI: Google Gemini (Interactions API) über das Google-Cloud-Projekt des Haushalts.
import { GoogleGenAI } from '@google/genai';
import { withSupabase } from '@supabase/server';

import {
  buildUserMessage,
  IMAGE_TYPES,
  type ImportKind,
  LIST_SCHEMA,
  LIST_SYSTEM_PROMPT,
  MAX_BODY,
  MAX_CATALOG,
  MAX_IMAGE_BASE64,
  MAX_NAME,
  MAX_OUTPUT_TOKENS,
  MAX_TEXT,
  RECEIPT_SCHEMA,
  RECEIPT_SYSTEM_PROMPT,
  RECIPE_SCHEMA,
  SYSTEM_PROMPT,
} from './prompt.ts';

const PROMPTS: Record<ImportKind, string> = {
  recipe: SYSTEM_PROMPT,
  list: LIST_SYSTEM_PROMPT,
  receipt: RECEIPT_SYSTEM_PROMPT,
};
const SCHEMAS = { recipe: RECIPE_SCHEMA, list: LIST_SCHEMA, receipt: RECEIPT_SCHEMA };

const MODEL = Deno.env.get('RECIPE_IMPORT_MODEL') ?? 'gemini-3.5-flash-lite';
/** Bon-Kürzel auflösen braucht das größere Modell (Flash-Lite rät daneben); ein Aufruf je Einkauf. */
const RECEIPT_MODEL = Deno.env.get('RECEIPT_MODEL') || 'gemini-3.5-flash';
/** So lange darf es brauchen, dann springt MODEL ein – Flash ist zu Spitzenzeiten oft überlastet. */
const RECEIPT_TIMEOUT_MS = 20_000;

/** Supabase-Secret, lokal in supabase/functions/.env. Fehlt er, antwortet die Funktion mit 503. */
const apiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
const gemini = apiKey ? new GoogleGenAI({ apiKey }) : null;

/** Nur die Fehlermeldung loggen – das ganze Fehlerobjekt kann Request-Details enthalten. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : 'unbekannter Fehler';
}

function fail(status: number, code: string): Response {
  return Response.json({ error: code }, { status });
}

/** Bild aus dem Body prüfen: null = keins, 'invalid' = unbrauchbar (Format, Größe, Zeichen). */
function parseImage(value: unknown): { data: string; mimeType: string } | null | 'invalid' {
  if (value === undefined || value === null) return null;
  const { data, mime_type: mimeType } = value as { data?: unknown; mime_type?: unknown };
  if (typeof data !== 'string' || typeof mimeType !== 'string') return 'invalid';
  if (!IMAGE_TYPES.includes(mimeType)) return 'invalid';
  if (data.length === 0 || data.length > MAX_IMAGE_BASE64) return 'invalid';
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return 'invalid';
  return { data, mimeType };
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req) => {
    if (req.method !== 'POST') return fail(405, 'method_not_allowed');
    if (!gemini) {
      console.error('GEMINI_API_KEY ist nicht gesetzt');
      return fail(503, 'not_configured');
    }

    // Größe vor dem Parsen begrenzen: jeder Aufruf kostet bei Gemini Geld.
    const raw = await req.text();
    if (raw.length > MAX_BODY + MAX_IMAGE_BASE64) return fail(413, 'body_too_large');
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return fail(400, 'invalid_json');
    }
    const { text, image, catalog, kind: rawKind } = (body ?? {}) as {
      text?: unknown;
      image?: unknown;
      catalog?: unknown;
      kind?: unknown;
    };
    const kind = (rawKind ?? 'recipe') as ImportKind;
    if (typeof kind !== 'string' || !Object.hasOwn(PROMPTS, kind)) {
      return fail(400, 'invalid_kind');
    }
    // Entweder Text oder ein Bild (Screenshot); ohne Bild gilt die alte Grenze für den Body.
    const picture = parseImage(image);
    if (picture === 'invalid' || (picture && kind === 'receipt')) return fail(400, 'invalid_image');
    if (!picture && raw.length > MAX_BODY) return fail(413, 'body_too_large');
    if (!picture && (typeof text !== 'string' || text.trim() === '')) {
      return fail(400, 'text_missing');
    }
    if (typeof text === 'string' && text.length > MAX_TEXT) return fail(413, 'text_too_long');
    const names = Array.isArray(catalog)
      ? catalog
        .filter((n): n is string => typeof n === 'string' && n.length <= MAX_NAME)
        .slice(0, MAX_CATALOG)
      : [];

    try {
      const ask = (model: string, options?: { timeout: number; maxRetries: number }) =>
        gemini.interactions.create({
          model,
          system_instruction: PROMPTS[kind],
          input: picture
            ? [
              { type: 'text', text: buildUserMessage(null, names, kind) },
              { type: 'image', data: picture.data, mime_type: picture.mimeType },
            ]
            : buildUserMessage(text as string, names, kind),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: SCHEMAS[kind],
          },
          // Kaum Nachdenken nötig: schneller und günstiger (Denk-Tokens kosten wie Ausgabe).
          generation_config: { thinking_level: 'minimal', max_output_tokens: MAX_OUTPUT_TOKENS },
          // Nichts bei Google aufbewahren – die Antwort wird nur einmal gebraucht.
          store: false,
        }, options);
      const interaction = kind === 'receipt'
        ? await ask(RECEIPT_MODEL, { timeout: RECEIPT_TIMEOUT_MS, maxRetries: 0 }).catch(
          (error) => {
            console.warn(
              'Bon: Ersatzmodell',
              (error as { status?: unknown }).status,
              describe(error),
            );
            return ask(MODEL);
          },
        )
        : await ask(MODEL);

      if (interaction.status !== 'completed') {
        console.error('Gemini-Antwort unvollständig', interaction.status);
        return fail(422, 'incomplete');
      }
      const json = interaction.output_text;
      if (!json) return fail(502, 'no_output');
      const result = JSON.parse(json);
      return Response.json({ [kind]: result });
    } catch (error) {
      const status = (error as { status?: unknown }).status;
      if (status === 429) return fail(429, 'rate_limited');
      if (status === 400 || status === 401 || status === 403) {
        console.error(
          'Gemini lehnt die Anfrage ab (Key, Abrechnung oder Modell prüfen)',
          status,
          describe(error),
        );
        return fail(503, 'not_configured');
      }
      console.error('Gemini-Fehler', status, describe(error));
      return fail(502, 'upstream_error');
    }
  }),
};
