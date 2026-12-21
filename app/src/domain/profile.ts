/**
 * Haushaltsprofil (V3, K1): Angaben, die jede KI-Anfrage als Kontext bekommt.
 * Alle Angaben sind optional; null heißt „keine Angabe“.
 */

export const DIETS = ['omnivore', 'vegetarian', 'pescetarian', 'vegan'] as const;
export type Diet = (typeof DIETS)[number];

/** Auswahl für die Kochzeit in Minuten; 60 steht für „eine Stunde oder länger“. */
export const COOKING_TIME_OPTIONS = [20, 30, 45, 60] as const;

/** Höchstlänge der Freitexte (wie die Prüfregel in der Datenbank). */
export const PROFILE_TEXT_MAX = 300;

export type ProfileFields = {
  diet: Diet | null;
  intolerances: string | null;
  dislikes: string | null;
  favorites: string | null;
  cookingTimeWeekdayMin: number | null;
  cookingTimeWeekendMin: number | null;
  leftoversWanted: boolean | null;
};

export const EMPTY_PROFILE: ProfileFields = {
  diet: null,
  intolerances: null,
  dislikes: null,
  favorites: null,
  cookingTimeWeekdayMin: null,
  cookingTimeWeekendMin: null,
  leftoversWanted: null,
};

/**
 * Freitext fürs Profil: Leerraum zusammenfassen, auf die Höchstlänge kürzen, leer → null.
 * Zeilenumbrüche werden zu Leerzeichen (die Felder sind einzeilig gedacht).
 */
export function cleanProfileText(text: string): string | null {
  const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, PROFILE_TEXT_MAX).trim();
  return cleaned === '' ? null : cleaned;
}

/** Wie viele der Angaben ausgefüllt sind – für die Zusammenfassung in den Einstellungen. */
export function countProfileAnswers(profile: ProfileFields): number {
  return Object.values(profile).filter((value) => value !== null).length;
}

export const PROFILE_FIELD_COUNT = Object.keys(EMPTY_PROFILE).length;
