/**
 * Geteilte Inhalte (M3b Schritt 3): Text oder Link aus dem Android-Teilen-Menü – Instagram,
 * ChatGPT, Claude, WhatsApp, Browser. Reine Funktionen; das Teilen selbst liefert
 * `expo-share-intent`, die Weiterleitung `src/ui/ShareDialog.tsx`.
 */

export type SharedContent = {
  /** Text für den Import (Betreff vorangestellt, falls er nicht schon drinsteht). */
  text: string;
  /** Erster Link – wird als Quelle des Rezepts gespeichert. */
  url: string | null;
  /** Nur ein Link ohne weiteren Text (typisch für Instagram): Inhalt muss eingefügt werden. */
  linkOnly: boolean;
};

const URL_PATTERN = /https?:\/\/[^\s<>"']+/i;
const URL_PATTERN_ALL = /https?:\/\/[^\s<>"']+/gi;

/**
 * Bereinigt, was eine andere App geteilt hat; null, wenn nichts Brauchbares dabei ist.
 * `title` ist der Betreff (Android `EXTRA_SUBJECT`), den manche Apps mitschicken.
 */
export function sharedContent(input: {
  text?: string | null;
  webUrl?: string | null;
  title?: string | null;
}): SharedContent | null {
  const body = (input.text ?? '').trim();
  const title = (input.title ?? '').trim();
  const text =
    title && !body.toLowerCase().includes(title.toLowerCase()) ? `${title}\n${body}` : body;
  const url = input.webUrl?.trim() || body.match(URL_PATTERN)?.[0] || null;
  if (!text.trim() && !url) return null;
  const withoutLinks = text.replace(URL_PATTERN_ALL, '').replace(/[\s\p{P}]/gu, '');
  return { text: text.trim() || (url ?? ''), url, linkOnly: withoutLinks === '' };
}

/** Hängt „Quelle: …“ an die Notizen an, wenn der Link dort noch nicht steht. */
export function withSource(notes: string, url: string | null): string {
  if (!url || notes.includes(url)) return notes;
  const line = `Quelle: ${url}`;
  return notes.trim() ? `${notes.trimEnd()}\n${line}` : line;
}
