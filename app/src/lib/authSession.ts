/**
 * Reine Hilfsfunktionen für die gespeicherte Sitzung (ohne Supabase-Client, damit sie mit Jest
 * testbar sind).
 */
import type { Session } from '@supabase/supabase-js';

/**
 * Schlüssel, unter dem supabase-js die Sitzung speichert (der Standard der Bibliothek). Nicht
 * ändern – sonst sind nach dem Update alle abgemeldet.
 */
export function sessionStorageKey(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
}

/** Gespeicherte Sitzung lesen; null, wenn keine da oder sie unbrauchbar ist. */
export function parseStoredSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as Partial<Session> | null;
    const complete =
      session?.access_token && session.refresh_token && session.expires_at && session.user?.id;
    return complete ? (session as Session) : null;
  } catch {
    return null;
  }
}

/**
 * Würde diese Anfrage ohne Anmeldung an Datenbank oder Edge Functions gehen? Lässt sich das Token
 * nicht erneuern, setzt supabase-js stattdessen den öffentlichen anon-Key ein (oder nichts).
 */
export function isAnonymousDataRequest(
  url: string,
  authorization: string | null,
  anonKey: string,
): boolean {
  if (!/\/(rest|functions)\/v1\//.test(url)) return false;
  return !authorization || authorization === `Bearer ${anonKey}`;
}
