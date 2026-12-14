/** Regeln rund um Haushalt und Einladung (reine Funktionen, ohne Supabase). */

/** Länge des Einladungscodes, wie ihn `create_invitation()` in der Datenbank erzeugt. */
export const INVITATION_CODE_LENGTH = 6;

/** Höchstlänge für den Haushaltsnamen – lang genug für „Wohnung Musterstraße“, kurz genug für den Kopf. */
export const HOUSEHOLD_NAME_MAX_LENGTH = 40;

/**
 * Bereitet eine Code-Eingabe auf: Großbuchstaben, nur Buchstaben und Ziffern, höchstens 6 Zeichen.
 * So schaden Leerzeichen, Bindestriche oder Kleinschreibung aus einer weitergeleiteten Nachricht nicht.
 */
export function normalizeInvitationCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, INVITATION_CODE_LENGTH);
}

export function isCompleteInvitationCode(code: string): boolean {
  return code.length === INVITATION_CODE_LENGTH && code === normalizeInvitationCode(code);
}

/** Bereinigt den Haushaltsnamen; leer bleibt leer → dann gilt der Vorschlag `fallback`. */
export function householdNameOrDefault(input: string, fallback: string): string {
  const name = input.trim().replace(/\s+/g, ' ').slice(0, HOUSEHOLD_NAME_MAX_LENGTH).trim();
  return name.length > 0 ? name : fallback;
}
