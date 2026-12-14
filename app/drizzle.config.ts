import { defineConfig } from 'drizzle-kit';

/**
 * Erzeugt aus src/db/schema.ts die SQL-Migrationen für die lokale SQLite-Datenbank.
 * Aufruf über `npm run db:generate` – das bündelt die SQL-Dateien danach in migrations.ts,
 * damit die App sie ohne Babel-/Metro-Sonderkonfiguration laden kann.
 */
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
});
