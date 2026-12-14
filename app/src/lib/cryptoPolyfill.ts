import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';

/**
 * React Native hat kein `crypto.subtle`. Ohne SHA-256 fällt Supabase bei PKCE auf die Methode
 * „plain“ zurück (Prüfwert = Geheimnis) – damit wäre der Code aus dem Rücksprung-Link allein
 * schon verwertbar. Dieses Modul ergänzt genau das, was supabase-js braucht, über expo-crypto.
 * Muss vor dem Erzeugen des Supabase-Clients importiert werden (siehe supabase.ts).
 */
type Digest = (
  algorithm: string | { name: string },
  data: Parameters<typeof digest>[1],
) => Promise<ArrayBuffer>;
type CryptoLike = {
  getRandomValues?: typeof getRandomValues;
  subtle?: { digest: Digest };
};

const g = globalThis as { crypto?: CryptoLike };
g.crypto ??= {};

if (typeof g.crypto.getRandomValues !== 'function') {
  g.crypto.getRandomValues = getRandomValues;
}

if (!g.crypto.subtle) {
  g.crypto.subtle = {
    digest(algorithm, data) {
      const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
      if (name.toUpperCase() !== 'SHA-256') {
        return Promise.reject(new Error(`Nicht unterstützter Hash-Algorithmus: ${name}`));
      }
      return digest(CryptoDigestAlgorithm.SHA256, data);
    },
  };
}
