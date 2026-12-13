import { randomUUID } from 'expo-crypto';
import { v5 as uuidv5 } from 'uuid';

/**
 * Fester Namensraum für deterministische IDs. Darf sich NIE ändern,
 * sonst passen lokal berechnete IDs nicht mehr zu den gespeicherten.
 */
const KUECHENZETTEL_NAMESPACE = '6f1d3c2a-8b47-4e2f-9a51-0c7e5d8b3f14';

/** Neue, zufällige ID für Datensätze, die mehrfach vorkommen dürfen (Artikel, Rezept, Kauf …). */
export function newId(): string {
  return randomUUID();
}

/**
 * ID für Datensätze, die es je Artikel nur einmal gibt (`shopping_item`, `pantry_item`).
 * Beide Geräte berechnen offline dieselbe ID – so entstehen keine Duplikate.
 * uuid v5 ist reines JavaScript (SHA-1) und braucht keine native Zufallsquelle.
 */
export function perItemId(
  kind: 'shopping_item' | 'pantry_item',
  householdId: string,
  itemId: string,
): string {
  return uuidv5(`${kind}:${householdId}:${itemId}`, KUECHENZETTEL_NAMESPACE);
}
