import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import * as schema from './schema';

/**
 * Die lokale Datenbank – eine Datei auf dem Gerät, die einzige Datenquelle der Oberfläche.
 * `enableChangeListener` braucht Drizzles `useLiveQuery`: Ändert sich eine Tabelle,
 * rendern die Komponenten, die sie abfragen, von selbst neu.
 */
const sqlite = openDatabaseSync('kuechenzettel.db', { enableChangeListener: true });

export const db = drizzle(sqlite, { schema });

export type Database = typeof db;
/** Eine laufende Transaktion – Schreibfunktionen nehmen sie entgegen, damit alles atomar bleibt. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
