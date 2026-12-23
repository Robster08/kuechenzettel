/**
 * Nachgebauter Supabase-Server für Tests der Sync-Engine: `sync_push` (Ändern, sonst Anlegen,
 * Menge ergänzen, ID-Umleitung, fremder Haushalt) und die Abfragen des Pulls. Das echte SQL prüft
 * supabase/tests/database/sync.test.sql.
 */
import { mergePending, type PushPatch, type PushResponse } from '@/sync/logic';

type Row = Record<string, unknown> & { id: string; updated_at: string };
type Result = { data: unknown; error: unknown };

export class FakeServer {
  tables = new Map<string, Map<string, Row>>();
  /** Alle Aufrufe von `sync_push`, mit den gesendeten Patches. */
  pushes: PushPatch[][] = [];
  /** Abgefragte Seiten je Pull: Tabelle und Untergrenze. */
  pulls: { table: string; since: string | null; rows: number }[] = [];
  /** Haushalt der angemeldeten Person (RLS). */
  household: string;
  offline = false;
  /** Vorübergehender Fehler (Deadlock …): `sync_push` bricht ab, nichts wird übernommen. */
  transientError: { code: string; message: string } | null = null;
  /** Lehnt einzelne Patches ab. */
  rejectWith: ((patch: PushPatch) => { code: string; message: string } | null) | null = null;
  private clock = Date.UTC(2026, 11, 10, 12);

  constructor(household: string) {
    this.household = household;
  }

  table(name: string): Map<string, Row> {
    if (!this.tables.has(name)) this.tables.set(name, new Map());
    return this.tables.get(name)!;
  }

  /** Schreibt wie das andere Gerät; der Server vergibt den Zeitstempel (Mikrosekunden). */
  write(table: string, fields: Record<string, unknown>, updatedAt?: string): void {
    this.clock += 1000;
    const stamp = updatedAt ?? new Date(this.clock).toISOString().replace('Z', '123+00:00');
    const id = String(fields.id);
    const row = { created_at: stamp, ...this.table(table).get(id), ...fields };
    this.table(table).set(id, { ...row, id, updated_at: stamp });
  }

  private push(patches: PushPatch[]): PushResponse {
    this.pushes.push(patches);
    const response: Required<PushResponse> = { rejected: [], redirects: [] };
    patches.forEach((patch, index) => {
      const { table, fields } = patch;
      const reject = (code: string, message: string) =>
        response.rejected.push({ index, code, message });
      const forced = this.rejectWith?.(patch);
      if (forced) return reject(forced.code, forced.message);
      const existing = this.table(table).get(String(fields.id));
      const household = existing?.household_id ?? fields.household_id;
      if (household !== this.household) return reject('42501', 'row-level security');
      if (!existing && table === 'item') {
        const twin = [...this.table('item').values()].find(
          (r) =>
            r.household_id === household &&
            r.name_normalized === fields.name_normalized &&
            !r.deleted_at,
        );
        if (twin) {
          response.redirects.push({ index, from: String(fields.id), to: twin.id });
          return;
        }
      }
      if (!existing && fields.item_id && !this.table('item').has(String(fields.item_id))) {
        return reject('23503', 'Artikel fehlt');
      }
      this.write(table, mergePending(existing ?? {}, [fields]));
    });
    return response;
  }

  /** Der Teil des Supabase-Clients, den die Sync-Engine nutzt. */
  client() {
    const answer = (run: () => unknown): Promise<Result> =>
      Promise.resolve(
        this.offline
          ? { data: null, error: new TypeError('Network request failed') }
          : { data: structuredClone(run()), error: null },
      );
    return {
      rpc: (_name: string, { patches }: { patches: PushPatch[] }) =>
        this.transientError
          ? Promise.resolve({ data: null, error: this.transientError })
          : answer(() => this.push(patches)),
      from: (table: string) => {
        let rows = [...this.table(table).values()];
        let since: string | null = null;
        let limit = Infinity;
        const query = {
          select: () => query,
          order: () => query,
          eq: (column: string, value: unknown) => {
            rows = rows.filter((r) => r[column] === value);
            return query;
          },
          gte: (_column: string, value: string) => {
            since = value;
            rows = rows.filter((r) => Date.parse(r.updated_at) >= Date.parse(value));
            return query;
          },
          // Nächste Seite: `updated_at.gt."T",and(updated_at.eq."T",id.gt.ID)`
          or: (filter: string) => {
            const match = /^updated_at\.gt\."(.+?)",and\(updated_at\.eq\."\1",id\.gt\.(.+)\)$/.exec(
              filter,
            );
            if (!match) throw new Error(`Unbekannter Filter: ${filter}`);
            const [, at, id] = match;
            rows = rows.filter((r) => r.updated_at > at || (r.updated_at === at && r.id > id));
            return query;
          },
          limit: (count: number) => {
            limit = count;
            return query;
          },
          then: (resolve: (result: Result) => unknown, reject: (e: unknown) => unknown) =>
            answer(() => {
              const visible = rows
                .filter((r) => r.household_id === this.household)
                .sort((a, b) =>
                  a.updated_at === b.updated_at
                    ? a.id.localeCompare(b.id)
                    : a.updated_at.localeCompare(b.updated_at),
                )
                .slice(0, limit);
              this.pulls.push({ table, since, rows: visible.length });
              return visible;
            }).then(resolve, reject),
        };
        return query;
      },
    };
  }
}
