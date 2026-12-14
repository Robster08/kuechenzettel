import { describe, expect, it } from '@jest/globals';

import startData from '../../db/startdata.json';
import { buildSeedRows, type StartData } from '../seed';

const household = '11111111-1111-4111-8111-111111111111';
const now = '2026-01-01T00:00:00.000Z';

describe('buildSeedRows mit den echten Startdaten', () => {
  const rows = buildSeedRows(household, startData as StartData, now);

  it('liefert 12 Kategorien, 4 Lagerorte und rund 150 Artikel', () => {
    expect(rows.categories).toHaveLength(12);
    expect(rows.storageLocations).toHaveLength(4);
    expect(rows.items.length).toBeGreaterThanOrEqual(140);
    expect(rows.items.length).toBeLessThanOrEqual(170);
  });

  it('übernimmt die Reihenfolge der Datei als Sortierung', () => {
    expect(rows.categories.map((c) => c.sortOrder)).toEqual(rows.categories.map((_, i) => i));
    expect(rows.categories[0].name).toBe('Obst & Gemüse');
  });

  it('verweist nur auf vorhandene Kategorien und Lagerorte', () => {
    const categoryIds = new Set(rows.categories.map((c) => c.id));
    const locationIds = new Set(rows.storageLocations.map((l) => l.id));
    for (const item of rows.items) {
      expect(categoryIds.has(item.categoryId)).toBe(true);
      expect(locationIds.has(item.defaultLocationId)).toBe(true);
    }
  });

  it('hat eindeutige IDs und normalisierte Namen', () => {
    const all = [...rows.categories, ...rows.storageLocations, ...rows.items];
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    expect(new Set(rows.items.map((i) => i.nameNormalized)).size).toBe(rows.items.length);
  });

  it('setzt Haushalt und Zeitstempel in jeder Zeile', () => {
    for (const row of [...rows.categories, ...rows.storageLocations, ...rows.items]) {
      expect(row.householdId).toBe(household);
      expect(row.createdAt).toBe(now);
    }
  });

  it('führt Glühbirnen nicht im Vorrat und setzt sie nicht automatisch auf die Liste', () => {
    const bulb = rows.items.find((i) => i.name === 'Glühbirnen');
    expect(bulb).toMatchObject({ trackInPantry: false, autoAddToList: false });
    const milk = rows.items.find((i) => i.name === 'Milch');
    expect(milk).toMatchObject({ trackInPantry: true, autoAddToList: true });
  });
});

describe('buildSeedRows', () => {
  const minimal: StartData = {
    version: 1,
    categories: [{ key: 'a', name: 'A' }],
    storageLocations: [{ key: 'x', name: 'X' }],
    items: [{ category: 'a', location: 'x', names: ['milch'] }],
  };

  it('ist deterministisch: gleiche Eingabe, gleiche IDs', () => {
    expect(buildSeedRows(household, minimal, now)).toEqual(buildSeedRows(household, minimal, now));
  });

  it('erzeugt je Haushalt andere IDs', () => {
    const other = '22222222-2222-4222-8222-222222222222';
    expect(buildSeedRows(other, minimal, now).items[0].id).not.toBe(
      buildSeedRows(household, minimal, now).items[0].id,
    );
  });

  it('schreibt Artikelnamen groß', () => {
    expect(buildSeedRows(household, minimal, now).items[0].name).toBe('Milch');
  });

  it('meldet unbekannte Kategorien und doppelte Artikel', () => {
    expect(() =>
      buildSeedRows(
        household,
        { ...minimal, items: [{ ...minimal.items[0], category: 'b' }] },
        now,
      ),
    ).toThrow('unbekannte Kategorie');
    expect(() =>
      buildSeedRows(
        household,
        { ...minimal, items: [{ ...minimal.items[0], names: ['Milch', 'milch'] }] },
        now,
      ),
    ).toThrow('doppelt');
  });
});
