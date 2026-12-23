/**
 * Ersatz für `expo-sqlite` in Jest: echtes SQLite im Speicher über das in Node eingebaute
 * `node:sqlite`. Darüber laufen der echte Drizzle-Treiber und die echten Migrationen – die Tests
 * prüfen also das SQL, das auch auf dem Handy läuft. Nur nachgebaut, was der Treiber aufruft.
 * Einbinden: `jest.mock('expo-sqlite', () => jest.requireActual('@/testing/expoSqlite'));`
 */

type SqlValue = string | number | null;
type Row = Record<string, SqlValue>;
type Statement = {
  all(...params: SqlValue[]): Row[];
  run(...params: SqlValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  columns(): unknown[];
  setReturnArrays(enabled: boolean): void;
};
// Eigene Typen statt @types/node: Dessen globale Typen würden sonst auch im App-Code gelten.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => { prepare(sql: string): Statement };
};

export function openDatabaseSync() {
  const sqlite = new DatabaseSync(':memory:');
  return {
    prepareSync(sql: string) {
      const objects = sqlite.prepare(sql);
      const arrays = sqlite.prepare(sql);
      arrays.setReturnArrays(true);
      // Nur Abfragen liefern Spalten; alles andere muss über run() laufen, sonst fehlt `changes`.
      const isQuery = objects.columns().length > 0;
      return {
        executeSync(params: SqlValue[]) {
          if (isQuery) {
            const rows = objects.all(...params);
            return {
              changes: 0,
              lastInsertRowId: 0,
              getAllSync: () => rows,
              getFirstSync: () => rows[0] ?? null,
            };
          }
          const { changes, lastInsertRowid } = objects.run(...params);
          return {
            changes: Number(changes),
            lastInsertRowId: Number(lastInsertRowid),
            getAllSync: () => [],
            getFirstSync: () => null,
          };
        },
        executeForRawResultSync(params: SqlValue[]) {
          const rows = arrays.all(...params);
          return { getAllSync: () => rows, getFirstSync: () => rows[0] ?? null };
        },
      };
    },
  };
}

export function addDatabaseChangeListener() {
  return { remove() {} };
}
