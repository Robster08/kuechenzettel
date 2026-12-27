/**
 * Merker „Startdaten fehlen noch“ je Haushalt. Wird direkt nach dem Anlegen gesetzt und erst nach
 * erfolgreichem Einspielen (`db/seed.ts`) gelöscht – stürzt die App dazwischen ab, holt der nächste
 * Start es nach.
 */
const pendingKey = (householdId: string) => `kuechenzettel.seedPending.${householdId}`;

export function markSeedPending(householdId: string): void {
  localStorage.setItem(pendingKey(householdId), '1');
}

export function isSeedPending(householdId: string): boolean {
  return localStorage.getItem(pendingKey(householdId)) !== null;
}

export function clearSeedPending(householdId: string): void {
  localStorage.removeItem(pendingKey(householdId));
}
