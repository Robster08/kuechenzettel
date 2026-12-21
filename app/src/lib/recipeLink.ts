/**
 * Rezeptseite abrufen (V3 Schritt 3, Import aus Link). Abgerufen wird direkt vom Handy wie im
 * Browser – kein Server dazwischen, daher auch kein Zugriff auf interne Adressen eines Servers.
 * Ausgewertet wird die Seite in `src/domain/recipeLink.ts`.
 */

/** Länger wartet die App nicht auf eine Seite. */
const TIMEOUT_MS = 20_000;
/** Größere Seiten werden nicht gelesen; Rezeptseiten haben meist 0,2–1 MB. */
const MAX_BYTES = 5_000_000;

/** HTML der Seite; wirft bei ungültigem Link, Fehlerstatus, Zeitüberschreitung oder Nicht-HTML. */
export async function fetchRecipePage(url: string): Promise<string> {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Nur http- und https-Links');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'de-DE,de;q=0.9' },
    });
    if (!response.ok) throw new Error(`Seite antwortet mit ${response.status}`);
    const type = response.headers.get('content-type') ?? '';
    if (type && !/html|xml/i.test(type)) throw new Error(`Keine Webseite (${type})`);
    if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) {
      throw new Error('Seite zu groß');
    }
    return (await response.text()).slice(0, MAX_BYTES);
  } finally {
    clearTimeout(timer);
  }
}
