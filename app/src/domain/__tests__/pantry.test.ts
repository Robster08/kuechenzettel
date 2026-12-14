import { describe, expect, it } from '@jest/globals';

import { decidePantryAdd, formatBestBefore, groupByLocation, nextPantryStatus } from '../pantry';

describe('nextPantryStatus', () => {
  it('schaltet da → knapp → leer → da', () => {
    expect(nextPantryStatus('available')).toBe('low');
    expect(nextPantryStatus('low')).toBe('empty');
    expect(nextPantryStatus('empty')).toBe('available');
  });
});

describe('groupByLocation', () => {
  const locations = [
    { id: 'kuehl', name: 'Kühlschrank', sortOrder: 0 },
    { id: 'schrank', name: 'Vorratsschrank', sortOrder: 1 },
  ];
  const entry = (id: string, itemName: string, locationId: string | null) => ({
    id,
    itemName,
    status: 'available' as const,
    bestBefore: null,
    locationId,
  });

  it('gruppiert nach Lagerort in dessen Reihenfolge, innerhalb alphabetisch', () => {
    const sections = groupByLocation(
      [
        entry('1', 'Reis', 'schrank'),
        entry('2', 'Milch', 'kuehl'),
        entry('3', 'Butter', 'kuehl'),
        entry('4', 'Nudeln', 'schrank'),
      ],
      locations,
      'Ohne Lagerort',
    );
    expect(sections.map((s) => [s.title, s.data.map((d) => d.itemName)])).toEqual([
      ['Kühlschrank', ['Butter', 'Milch']],
      ['Vorratsschrank', ['Nudeln', 'Reis']],
    ]);
  });

  it('sammelt Einträge ohne oder mit gelöschtem Lagerort am Ende', () => {
    const sections = groupByLocation(
      [entry('1', 'Kerzen', null), entry('2', 'Milch', 'kuehl'), entry('3', 'Eis', 'weg')],
      locations,
      'Ohne Lagerort',
    );
    expect(sections.map((s) => [s.key, s.title, s.data.length])).toEqual([
      ['kuehl', 'Kühlschrank', 1],
      ['other', 'Ohne Lagerort', 2],
    ]);
  });
});

describe('formatBestBefore', () => {
  const today = new Date(2026, 11, 14);

  it('zeigt Tag und Monat im laufenden Jahr', () => {
    expect(formatBestBefore('2026-12-16', today)).toBe('16.12.');
  });

  it('hängt in anderen Jahren das Jahr zweistellig an', () => {
    expect(formatBestBefore('2027-01-03', today)).toBe('03.01.27');
  });

  it('lässt unbekannte Formate unverändert', () => {
    expect(formatBestBefore('bald', today)).toBe('bald');
  });
});

describe('decidePantryAdd', () => {
  it('legt einen fehlenden Eintrag neu an', () => {
    expect(decidePantryAdd(null)).toEqual({ kind: 'create' });
  });

  it('belebt einen gelöschten Eintrag wieder', () => {
    expect(decidePantryAdd({ status: 'empty', deletedAt: '2026-12-01T00:00:00Z' })).toEqual({
      kind: 'revive',
    });
  });

  it('setzt knappe und leere Einträge auf da', () => {
    expect(decidePantryAdd({ status: 'low', deletedAt: null })).toEqual({
      kind: 'restock',
      previousStatus: 'low',
    });
    expect(decidePantryAdd({ status: 'empty', deletedAt: null })).toEqual({
      kind: 'restock',
      previousStatus: 'empty',
    });
  });

  it('tut nichts, wenn der Artikel schon da ist', () => {
    expect(decidePantryAdd({ status: 'available', deletedAt: null })).toEqual({
      kind: 'alreadyAvailable',
    });
  });
});
