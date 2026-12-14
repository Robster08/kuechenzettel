/**
 * ID-Umleitung mit zwei simulierten Geräten und einem simulierten Server
 * (docs/roadmap.md, M1 Schritt 5). Der Server bildet nur nach, was `sync_push` für diesen Fall
 * tut: eindeutiger Artikelname je Haushalt → Umleitung, fehlender Artikel → Fremdschlüssel-Fehler.
 * Das echte SQL prüft supabase/tests/database/sync.test.sql.
 */
import { describe, expect, it } from '@jest/globals';

import { perItemId } from '@/domain/ids';

import {
  buildIdMap,
  buildPushPatches,
  rewriteEntry,
  splitPushResult,
  type OutboxEntry,
  type PushPatch,
  type PushResponse,
} from '../logic';

const HH = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

type Row = Record<string, unknown>;

class FakeServer {
  tables = new Map<string, Map<string, Row>>();

  table(name: string): Map<string, Row> {
    if (!this.tables.has(name)) this.tables.set(name, new Map());
    return this.tables.get(name)!;
  }

  syncPush(patches: PushPatch[]): PushResponse {
    const response: Required<PushResponse> = { rejected: [], redirects: [] };
    patches.forEach(({ table, fields }, index) => {
      const rows = this.table(table);
      const id = String(fields.id);
      const existing = rows.get(id);
      if (existing) {
        rows.set(id, { ...existing, ...fields });
        return;
      }
      if (table === 'item') {
        const twin = [...rows.values()].find(
          (r) =>
            r.household_id === fields.household_id && r.name_normalized === fields.name_normalized,
        );
        if (twin) {
          response.redirects.push({ index, from: id, to: String(twin.id) });
          return;
        }
      } else if (!this.table('item').has(String(fields.item_id))) {
        response.rejected.push({ index, code: '23503', message: 'Artikel fehlt' });
        return;
      }
      rows.set(id, { ...fields });
    });
    return response;
  }
}

/** Ein Gerät mit Outbox; der Push-Ablauf entspricht engine.ts (ohne lokale Datenbank). */
class FakeDevice {
  outbox: (OutboxEntry & { error?: string })[] = [];
  private nextId = 1;

  constructor(private server: FakeServer) {}

  write(tableName: string, fields: Row) {
    this.outbox.push({ id: this.nextId++, tableName, rowId: String(fields.id), fields });
  }

  /** Legt einen neuen Artikel an, setzt ihn auf die Liste und hakt ihn ab. */
  buyNewItem(itemId: string, name: string, note: string | null, purchaseId: string) {
    const shoppingId = perItemId('shopping_item', HH, itemId);
    this.write('item', { id: itemId, household_id: HH, name, name_normalized: name.toLowerCase() });
    this.write('shopping_item', {
      id: shoppingId,
      household_id: HH,
      item_id: itemId,
      state: 'open',
      note,
    });
    this.write('purchase', { id: purchaseId, household_id: HH, item_id: itemId });
    this.write('shopping_item', { id: shoppingId, state: 'done' });
  }

  push() {
    for (;;) {
      const entries = this.outbox.filter((e) => !e.error);
      if (entries.length === 0) return;
      const response = this.server.syncPush(buildPushPatches(entries));
      const { acceptedIds, rejected } = splitPushResult(entries, response);
      this.outbox = this.outbox.filter((e) => !acceptedIds.includes(e.id));
      const idMap = buildIdMap(entries, response.redirects);
      const rewritten = new Set<number>();
      this.outbox = this.outbox.map((e) => {
        const changed = e.error ? null : rewriteEntry(e, idMap);
        if (!changed) return e;
        rewritten.add(e.id);
        return changed;
      });
      for (const r of rejected) {
        if (rewritten.has(r.id)) continue;
        const e = this.outbox.find((x) => x.id === r.id);
        if (e) e.error = r.error;
      }
      if (idMap.size === 0) return;
    }
  }
}

const ITEM_A = '11111111-1111-4111-8111-111111111111';
const ITEM_B = '22222222-2222-4222-8222-222222222222';

describe('ID-Umleitung bei doppelt angelegtem Artikel', () => {
  it('führt Artikel, Listeneintrag und Käufe beider Geräte zusammen', () => {
    const server = new FakeServer();
    const a = new FakeDevice(server);
    const b = new FakeDevice(server);

    // Beide offline: derselbe neue Artikel unter verschiedenen IDs.
    a.buyNewItem(ITEM_A, 'Kokosmilch', '1 Dose', 'p-a');
    b.buyNewItem(ITEM_B, 'Kokosmilch', '2 Dosen', 'p-b');

    a.push();
    b.push();

    expect(a.outbox).toEqual([]);
    expect(b.outbox).toEqual([]);

    const items = [...server.table('item').values()];
    expect(items.map((i) => i.id)).toEqual([ITEM_A]);

    const shopping = [...server.table('shopping_item').values()];
    expect(shopping).toHaveLength(1);
    expect(shopping[0]).toMatchObject({
      id: perItemId('shopping_item', HH, ITEM_A),
      item_id: ITEM_A,
      state: 'done',
      note: '2 Dosen', // zuletzt angekommen gewinnt
    });

    const purchases = [...server.table('purchase').values()];
    expect(purchases.map((p) => [p.id, p.item_id])).toEqual([
      ['p-a', ITEM_A],
      ['p-b', ITEM_A],
    ]);
  });

  it('behält die Menge, wenn das zweite Gerät keine angegeben hat', () => {
    const server = new FakeServer();
    const a = new FakeDevice(server);
    const b = new FakeDevice(server);

    a.buyNewItem(ITEM_A, 'Kokosmilch', '1 Dose', 'p-a');
    b.buyNewItem(ITEM_B, 'Kokosmilch', null, 'p-b');
    a.push();
    b.push();

    const shopping = [...server.table('shopping_item').values()];
    expect(shopping).toHaveLength(1);
    expect(shopping[0]).toMatchObject({ item_id: ITEM_A, state: 'done', note: '1 Dose' });
  });

  it('übernimmt die Menge, wenn erst das zweite Gerät eine angegeben hat', () => {
    const server = new FakeServer();
    const a = new FakeDevice(server);
    const b = new FakeDevice(server);

    a.buyNewItem(ITEM_A, 'Kokosmilch', null, 'p-a');
    b.buyNewItem(ITEM_B, 'Kokosmilch', '2 Dosen', 'p-b');
    a.push();
    b.push();

    expect([...server.table('shopping_item').values()][0]).toMatchObject({ note: '2 Dosen' });
  });

  it('markiert Patches als abgelehnt, die nichts mit der Umleitung zu tun haben', () => {
    const server = new FakeServer();
    const a = new FakeDevice(server);
    a.write('purchase', { id: 'p-x', household_id: HH, item_id: 'gibt-es-nicht' });
    a.push();
    expect(a.outbox).toHaveLength(1);
    expect(a.outbox[0].error).toMatch(/^23503/);
  });
});
