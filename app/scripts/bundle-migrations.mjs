// Bündelt die von drizzle-kit erzeugten SQL-Migrationen in src/db/migrations/migrations.ts.
// So kann die App sie als normales TypeScript importieren (Metro kann keine .sql-Dateien laden).
// Aufruf über `npm run db:generate`; die erzeugte Datei nicht von Hand bearbeiten.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', 'src', 'db', 'migrations');
const journal = JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8'));

const entries = journal.entries.map((entry) => {
  const key = `m${String(entry.idx).padStart(4, '0')}`;
  const sql = readFileSync(join(dir, `${entry.tag}.sql`), 'utf8');
  return `  ${key}: ${JSON.stringify(sql)},`;
});

const output = `// Automatisch erzeugt von scripts/bundle-migrations.mjs – nicht von Hand bearbeiten.
// Quelle: die .sql-Dateien und meta/_journal.json in diesem Ordner (npm run db:generate).

export const migrations = {
  journal: ${JSON.stringify({ entries: journal.entries })},
  migrations: {
${entries.join('\n')}
  },
};
`;

writeFileSync(join(dir, 'migrations.ts'), output);
console.log(`migrations.ts geschrieben (${entries.length} Migration(en)).`);
