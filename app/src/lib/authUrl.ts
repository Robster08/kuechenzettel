/**
 * Reine Hilfsfunktionen für die Anmeldung (ohne Supabase, damit sie mit Jest testbar sind).
 */

/** Länge des Anmeldecodes aus der E-Mail. Muss zu `auth.email.otp_length` in supabase/config.jsonc passen. */
export const OTP_LENGTH = 6;

export type AuthCallback = {
  /** Einmal-Code aus dem PKCE-Ablauf, wird gegen eine Sitzung getauscht. */
  code: string | null;
  /** Fehlermeldung von Supabase (z. B. abgelaufener Link), sonst null. */
  error: string | null;
};

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function parseParams(part: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const pair of part.split('&')) {
    if (!pair) continue;
    const index = pair.indexOf('=');
    const key = decode(index < 0 ? pair : pair.slice(0, index));
    params[key] = index < 0 ? '' : decode(pair.slice(index + 1));
  }
  return params;
}

/**
 * Liest Code oder Fehler aus der Rücksprung-Adresse (z. B. `kuechenzettel://auth/callback?code=…`).
 * Supabase meldet Fehler je nach Ablauf in der Query oder im Fragment (`#error=…`), daher beides.
 */
export function parseAuthCallback(url: string): AuthCallback {
  const hashIndex = url.indexOf('#');
  const beforeHash = hashIndex < 0 ? url : url.slice(0, hashIndex);
  const hash = hashIndex < 0 ? '' : url.slice(hashIndex + 1);
  const queryIndex = beforeHash.indexOf('?');
  const query = queryIndex < 0 ? '' : beforeHash.slice(queryIndex + 1);

  const params = { ...parseParams(hash), ...parseParams(query) };
  return {
    code: params.code || null,
    error: params.error_description || params.error || null,
  };
}

/** E-Mail-Adresse so, wie Supabase sie speichert: ohne Leerzeichen, klein geschrieben. */
export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

/** Grobe Plausibilitätsprüfung vor dem Senden – die echte Prüfung macht Supabase. */
export function isPlausibleEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(input));
}

/** Nur Ziffern behalten (z. B. „123 456“ aus der Zwischenablage), höchstens OTP_LENGTH Stellen. */
export function normalizeOtpCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, OTP_LENGTH);
}
