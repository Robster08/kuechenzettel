/**
 * Geteilte Inhalte (M3b Schritt 3): Text oder Link aus dem Android-Teilen-Menü – Instagram,
 * ChatGPT, Claude, WhatsApp, Browser. Reine Funktionen; das Teilen selbst liefert
 * `expo-share-intent`, die Weiterleitung `src/ui/ShareDialog.tsx`.
 */

import { parseRecipeText } from './recipeText';

export type SharedContent = {
  /** Text für den Import (Betreff vorangestellt, falls er nicht schon drinsteht). */
  text: string;
  /** Erster Link – wird als Quelle des Rezepts gespeichert. */
  url: string | null;
  /** Nur ein Link ohne weiteren Text (typisch für Instagram): Inhalt muss eingefügt werden. */
  linkOnly: boolean;
  /** Geteiltes Bild (Screenshot, Foto): wird statt des Texts von der KI gelesen. */
  image: SharedImage | null;
  /** Geteiltes PDF: digitaler Kassenbon (Kaufland-App). */
  pdfUri: string | null;
};

export type SharedImage = { uri: string; mimeType: string };

/** Bildformate, die der KI-Import liest (wie `IMAGE_TYPES` der Edge Function). */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif'];

const URL_PATTERN = /https?:\/\/[^\s<>"']+/i;
const URL_PATTERN_ALL = /https?:\/\/[^\s<>"']+/gi;

/**
 * Bereinigt, was eine andere App geteilt hat; null, wenn nichts Brauchbares dabei ist.
 * `title` ist der Betreff (Android `EXTRA_SUBJECT`), den manche Apps mitschicken. Von geteilten
 * Dateien zählt nur das erste PDF (Kassenbon), sonst das erste Bild in einem lesbaren Format.
 */
export function sharedContent(input: {
  text?: string | null;
  webUrl?: string | null;
  title?: string | null;
  files?: { path: string; mimeType: string }[] | null;
}): SharedContent | null {
  const pdfUri =
    input.files?.find((f) => f.mimeType.toLowerCase() === 'application/pdf')?.path ?? null;
  const file = input.files?.find((f) => IMAGE_TYPES.includes(f.mimeType.toLowerCase()));
  const image = file ? { uri: file.path, mimeType: file.mimeType.toLowerCase() } : null;
  const body = (input.text ?? '').trim();
  const title = (input.title ?? '').trim();
  const text =
    title && !body.toLowerCase().includes(title.toLowerCase()) ? `${title}\n${body}` : body;
  const url = input.webUrl?.trim() || body.match(URL_PATTERN)?.[0] || null;
  if (!text.trim() && !url && !image && !pdfUri) return null;
  const withoutLinks = text.replace(URL_PATTERN_ALL, '').replace(/[\s\p{P}]/gu, '');
  return {
    text: text.trim() || (url ?? ''),
    url,
    linkOnly: !image && !pdfUri && withoutLinks === '',
    image,
    pdfUri,
  };
}

/** Hängt „Quelle: …“ an die Notizen an, wenn der Link dort noch nicht steht. */
export function withSource(notes: string, url: string | null): string {
  if (!url || notes.includes(url)) return notes;
  const line = `Quelle: ${url}`;
  return notes.trim() ? `${notes.trimEnd()}\n${line}` : line;
}

/** Längerer Text neben dem Link ist eher das Rezept selbst als ein Titel. */
const MAX_TEXT_BESIDE_LINK = 300;

/**
 * Link, dessen Seite das Rezept enthält; null, wenn das Rezept im Text selbst steht. Viele Apps
 * teilen zum Link noch Titel oder Werbesatz (Chefkoch: „Titel + Link“) – das zählt als Link.
 * Text mit mehreren Links, mit Zutaten oder von größerer Länge bleibt beim Text-Import.
 */
export function pageLink(text: string): string | null {
  const links = new Set(
    (text.match(URL_PATTERN_ALL) ?? []).map((link) => link.replace(/[.,;:!?)\]]+$/, '')),
  );
  if (links.size !== 1) return null;
  const rest = text.replace(URL_PATTERN_ALL, '').trim();
  if (rest.length > MAX_TEXT_BESIDE_LINK) return null;
  if (parseRecipeText(rest).ingredients.length >= 2) return null;
  return [...links][0];
}
