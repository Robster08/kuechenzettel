import { describe, expect, it } from '@jest/globals';

import { item, shoppingItem } from '@/db/schema';
import { perItemId } from '@/domain/ids';

import {
  advanceCursor,
  buildIdMap,
  buildPushPatches,
  fromServerRow,
  mergePending,
  pullSince,
  rewriteEntry,
  splitPushResult,
  type OutboxEntry,
} from '../logic';

const entry = (id: number, tableName: string, fields: Record<string, unknown>): OutboxEntry => ({
  id,
  tableName,
  rowId: `row-${id}`,
  fields,
});

describe('buildPushPatches', () => {
  it('behält die Reihenfolge der Outbox und setzt die id aus dem Eintrag', () => {
    const patches = buildPushPatches([
      entry(1, 'item', { name: 'Milch' }),
      entry(2, 'shopping_item', { state: 'open' }),
      entry(3, 'shopping_item', { id: 'egal', state: 'done' }),
    ]);
    expect(patches).toEqual([
      { table: 'item', fields: { name: 'Milch', id: 'row-1' } },
      { table: 'shopping_item', fields: { state: 'open', id: 'row-2' } },
      { table: 'shopping_item', fields: { state: 'done', id: 'row-3' } },
    ]);
  });
});

describe('splitPushResult', () => {
  it('trennt angenommene und abgelehnte Einträge über den Index', () => {
    const entries = [entry(7, 'item', {}), entry(8, 'item', {}), entry(9, 'item', {})];
    expect(
      splitPushResult(entries, {
        rejected: [{ index: 1, code: '23505', message: 'doppelt' }],
      }),
    ).toEqual({ acceptedIds: [7, 9], rejected: [{ id: 8, error: '23505: doppelt' }] });
  });

  it('nimmt ohne Ablehnungen alles an', () => {
    expect(splitPushResult([entry(1, 'item', {})], { rejected: [] })).toEqual({
      acceptedIds: [1],
      rejected: [],
    });
  });
});

describe('mergePending', () => {
  it('legt eigene Patches in Reihenfolge über die Serverzeile', () => {
    const server = { id: 'a', state: 'open', note: 'vom Server', updated_at: 't1' };
    expect(mergePending(server, [{ state: 'done' }, { state: 'open', note: null }])).toEqual({
      id: 'a',
      state: 'open',
      note: null,
      updated_at: 't1',
    });
  });

  it('lässt die Serverzeile ohne Patches unverändert', () => {
    const server = { id: 'a', state: 'done' };
    expect(mergePending(server, [])).toEqual(server);
    expect(mergePending(server, [])).not.toBe(server);
  });
});

describe('fromServerRow', () => {
  it('übersetzt Postgres-Spalten in Drizzle-Schlüssel und lässt Unbekanntes weg', () => {
    expect(
      fromServerRow(item, {
        id: 'i1',
        household_id: 'h1',
        name: 'Milch',
        name_normalized: 'milch',
        category_id: null,
        track_in_pantry: false,
        updated_at: '2026-12-14T10:00:00.123456+00:00',
        server_only: 'x',
      }),
    ).toEqual({
      id: 'i1',
      householdId: 'h1',
      name: 'Milch',
      nameNormalized: 'milch',
      categoryId: null,
      trackInPantry: false,
      updatedAt: '2026-12-14T10:00:00.123456+00:00',
    });
  });

  it('übernimmt null-Werte (z. B. zurückgesetztes done_at)', () => {
    expect(fromServerRow(shoppingItem, { id: 's1', done_at: null })).toEqual({
      id: 's1',
      doneAt: null,
    });
  });
});

describe('pullSince', () => {
  it('zieht die Überlappung ab und versteht Mikrosekunden', () => {
    expect(pullSince('2026-12-14T10:00:05.123456+00:00')).toBe('2026-12-14T10:00:00.123Z');
    expect(pullSince('2026-12-14T10:00:05+00:00')).toBe('2026-12-14T10:00:00.000Z');
  });

  it('holt ohne (gültigen) Cursor alles', () => {
    expect(pullSince(null)).toBeNull();
    expect(pullSince('kaputt')).toBeNull();
  });
});

describe('advanceCursor', () => {
  it('nimmt den letzten Zeitstempel der sortierten Seite', () => {
    expect(advanceCursor('t0', [{ updated_at: 't1' }, { updated_at: 't2' }])).toBe('t2');
  });

  it('behält den Cursor bei einer leeren Seite', () => {
    expect(advanceCursor('t0', [])).toBe('t0');
    expect(advanceCursor(null, [])).toBeNull();
  });
});

describe('buildIdMap', () => {
  it('ordnet Artikel und seine deterministischen Listen-/Vorrats-IDs neu zu', () => {
    const hh = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const map = buildIdMap(
      [entry(1, 'item', { household_id: hh })],
      [{ index: 0, from: 'alt', to: 'neu' }],
    );
    expect(map.get('alt')).toBe('neu');
    expect(map.get(perItemId('shopping_item', hh, 'alt'))).toBe(
      perItemId('shopping_item', hh, 'neu'),
    );
    expect(map.get(perItemId('pantry_item', hh, 'alt'))).toBe(perItemId('pantry_item', hh, 'neu'));
  });

  it('ist ohne Umleitungen leer', () => {
    expect(buildIdMap([], undefined).size).toBe(0);
  });
});

describe('rewriteEntry', () => {
  const map = new Map([
    ['alt', 'neu'],
    ['liste-alt', 'liste-neu'],
  ]);

  it('schreibt Zeilen-ID und Verweis auf den Artikel um', () => {
    const e = {
      id: 5,
      tableName: 'shopping_item',
      rowId: 'liste-alt',
      fields: { id: 'liste-alt', item_id: 'alt', note: 'x' },
    };
    expect(rewriteEntry(e, map)).toEqual({
      id: 5,
      tableName: 'shopping_item',
      rowId: 'liste-neu',
      fields: { id: 'liste-neu', item_id: 'neu', note: 'x' },
    });
  });

  it('lässt eine leere Spezifikation eines umgeleiteten Listeneintrags weg', () => {
    const e = {
      id: 7,
      tableName: 'shopping_item',
      rowId: 'liste-alt',
      fields: { id: 'liste-alt', item_id: 'alt', note: null, state: 'open' },
    };
    expect(rewriteEntry(e, map)?.fields).toEqual({
      id: 'liste-neu',
      item_id: 'neu',
      state: 'open',
    });
  });

  it('gibt null zurück, wenn der Eintrag nicht betroffen ist', () => {
    expect(rewriteEntry(entry(6, 'purchase', { item_id: 'anderer' }), map)).toBeNull();
  });
});
