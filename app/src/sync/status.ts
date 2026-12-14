/**
 * Reine Regeln für Wiederholung (Backoff) und die Statusanzeige des Abgleichs.
 * Konzept: docs/architektur.md, Abschnitt 3.2; Anzeige: docs/ux-flows.md (Punkt im Kopf).
 */

/** Erster Wiederholungsabstand nach einem Fehler. */
export const BACKOFF_BASE_MS = 2000;

/** Längster Abstand zwischen zwei Versuchen. */
export const BACKOFF_MAX_MS = 5 * 60 * 1000;

/**
 * Wartezeit vor dem nächsten Versuch nach `failures` Fehlschlägen in Folge:
 * 2 s, 4 s, 8 s … höchstens 5 min. Ohne Fehler wird nicht gewartet.
 */
export function backoffDelay(failures: number): number {
  if (failures <= 0) return 0;
  return Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);
}

/**
 * Ist das Gerät online? NetInfo meldet `null`, solange es noch nicht geprüft hat –
 * dann gilt das Gerät als online (lieber einmal vergeblich versuchen als nie).
 */
export function isOnline(state: {
  isConnected: boolean | null;
  isInternetReachable: boolean | null | undefined;
}): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

/**
 * Was die Anzeige im Kopf zeigt:
 * - offline: kein Netz (ausstehende Änderungen werden später übertragen)
 * - error:   online, aber der letzte Abgleich ist fehlgeschlagen (z. B. Server nicht erreichbar)
 * - pending: online, Änderungen warten noch auf Übertragung
 * - ok:      alles übertragen – dann zeigt die Anzeige nichts
 */
export type SyncIndicator = 'offline' | 'error' | 'pending' | 'ok';

export function syncIndicator(input: {
  online: boolean;
  failures: number;
  pending: number;
}): SyncIndicator {
  if (!input.online) return 'offline';
  if (input.failures > 0) return 'error';
  if (input.pending > 0) return 'pending';
  return 'ok';
}
