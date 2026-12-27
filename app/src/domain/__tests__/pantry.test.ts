import { describe, expect, it } from '@jest/globals';

import {
  bestBeforeFromPreset,
  bestBeforeInputText,
  checkLocationName,
  daysUntil,
  entriesOfCount,
  decidePantryAdd,
  expiringEntries,
  expiryState,
  filterPantry,
  formatBestBefore,
  groupByLocation,
  groupByStatus,
  listEffectOfPantryStatus,
  nextPantryStatus,
  nextSortOrder,
  pantryCounts,
  parseBestBefore,
  visiblePantry,
  type ShoppingSnapshot,
} from '../pantry';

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

describe('listEffectOfPantryStatus', () => {
  const tracked = { autoAddToList: true, trackInPantry: true };
  const snapshot = (over: Partial<ShoppingSnapshot>): ShoppingSnapshot => ({
    state: 'open',
    source: 'manual',
    note: null,
    recipeId: null,
    addedBy: 'u1',
    doneAt: null,
    doneBy: null,
    deletedAt: null,
    ...over,
  });

  it('setzt knappe und leere Artikel auf die Liste, wenn noch kein Eintrag existiert', () => {
    expect(listEffectOfPantryStatus('low', tracked, null)).toEqual({ kind: 'add', previous: null });
    expect(listEffectOfPantryStatus('empty', tracked, null)).toEqual({
      kind: 'add',
      previous: null,
    });
  });

  it('öffnet einen erledigten oder entfernten Eintrag wieder und merkt sich den alten Stand', () => {
    const done = snapshot({ state: 'done', doneAt: '2026-12-01T10:00:00Z', doneBy: 'u2' });
    expect(listEffectOfPantryStatus('empty', tracked, done)).toEqual({
      kind: 'add',
      previous: done,
    });
    const removed = snapshot({ state: 'removed', source: 'pantry' });
    expect(listEffectOfPantryStatus('low', tracked, removed)).toEqual({
      kind: 'add',
      previous: removed,
    });
  });

  it('legt nichts doppelt an, wenn der Artikel schon offen auf der Liste steht', () => {
    expect(listEffectOfPantryStatus('low', tracked, snapshot({}))).toEqual({ kind: 'none' });
    expect(listEffectOfPantryStatus('empty', tracked, snapshot({ source: 'pantry' }))).toEqual({
      kind: 'none',
    });
  });

  it('respektiert „nie automatisch auf die Liste“', () => {
    expect(
      listEffectOfPantryStatus('empty', { autoAddToList: false, trackInPantry: true }, null),
    ).toEqual({ kind: 'none' });
  });

  it('entfernt beim Wechsel auf da nur automatisch angelegte, offene Einträge', () => {
    expect(listEffectOfPantryStatus('available', tracked, snapshot({ source: 'pantry' }))).toEqual({
      kind: 'remove',
    });
    expect(listEffectOfPantryStatus('available', tracked, snapshot({ source: 'manual' }))).toEqual({
      kind: 'none',
    });
    expect(listEffectOfPantryStatus('available', tracked, snapshot({ source: 'recipe' }))).toEqual({
      kind: 'none',
    });
    expect(
      listEffectOfPantryStatus('available', tracked, snapshot({ source: 'pantry', state: 'done' })),
    ).toEqual({ kind: 'none' });
    expect(listEffectOfPantryStatus('available', tracked, null)).toEqual({ kind: 'none' });
  });

  it('behandelt einen gelöschten Listeneintrag wie keinen', () => {
    const deleted = snapshot({ deletedAt: '2026-12-01T00:00:00Z' });
    expect(listEffectOfPantryStatus('low', tracked, deleted)).toEqual({
      kind: 'add',
      previous: deleted,
    });
  });
});

describe('bestBeforeFromPreset', () => {
  const today = new Date(2026, 11, 14);

  it('rechnet +3 Tage und +1 Woche über den Jahreswechsel', () => {
    expect(bestBeforeFromPreset('days3', today)).toBe('2026-12-17');
    expect(bestBeforeFromPreset('week1', new Date(2026, 11, 28))).toBe('2027-01-04');
  });

  it('rechnet +1 Monat und kürzt am Monatsende', () => {
    expect(bestBeforeFromPreset('month1', today)).toBe('2027-01-14');
    expect(bestBeforeFromPreset('month1', new Date(2027, 0, 31))).toBe('2027-02-28');
  });
});

describe('parseBestBefore', () => {
  const today = new Date(2026, 11, 14);

  it('versteht Datum mit und ohne Jahr', () => {
    expect(parseBestBefore('16.12.', today)).toBe('2026-12-16');
    expect(parseBestBefore('16.12', today)).toBe('2026-12-16');
    expect(parseBestBefore('3.1.27', today)).toBe('2027-01-03');
    expect(parseBestBefore(' 03.01.2027 ', today)).toBe('2027-01-03');
  });

  it('nimmt ohne Jahr das nächste Jahr, wenn das Datum lange zurückliegt', () => {
    expect(parseBestBefore('5.1.', today)).toBe('2027-01-05');
    expect(parseBestBefore('1.12.', today)).toBe('2026-12-01');
  });

  it('lehnt Unsinn ab', () => {
    expect(parseBestBefore('31.2.', today)).toBeNull();
    expect(parseBestBefore('morgen', today)).toBeNull();
    expect(parseBestBefore('', today)).toBeNull();
  });
});

describe('bestBeforeInputText', () => {
  it('zeigt das MHD mit zweistelligem Jahr', () => {
    expect(bestBeforeInputText('2027-01-03')).toBe('03.01.27');
    expect(bestBeforeInputText(null)).toBe('');
  });
});

describe('Status-Gruppierung und Filter', () => {
  const entry = (itemName: string, status: 'available' | 'low' | 'empty') => ({
    id: itemName,
    itemName,
    status,
    bestBefore: null,
    locationId: null,
  });
  const entries = [entry('Reis', 'available'), entry('Milch', 'empty'), entry('Äpfel', 'low')];

  it('gruppiert leer, knapp, da – leere Gruppen fallen weg', () => {
    const sections = groupByStatus(entries, { empty: 'Leer', low: 'Knapp', available: 'Da' });
    expect(sections.map((s) => s.title)).toEqual(['Leer', 'Knapp', 'Da']);
    expect(
      groupByStatus([entry('Reis', 'available')], { empty: 'L', low: 'K', available: 'D' }),
    ).toHaveLength(1);
  });

  it('filtert nach Namensteil, ohne Groß-/Kleinschreibung', () => {
    expect(filterPantry(entries, 'mil').map((e) => e.itemName)).toEqual(['Milch']);
    expect(filterPantry(entries, 'ÄPF').map((e) => e.itemName)).toEqual(['Äpfel']);
    expect(filterPantry(entries, '  ')).toHaveLength(3);
  });
});

describe('Läuft bald ab', () => {
  const today = new Date(2026, 11, 14, 21, 30);
  const entry = (itemName: string, bestBefore: string | null) => ({
    id: itemName,
    itemName,
    status: 'available' as const,
    bestBefore,
    locationId: null,
  });

  it('zählt ganze Tage, unabhängig von der Uhrzeit', () => {
    expect(daysUntil('2026-12-14', today)).toBe(0);
    expect(daysUntil('2026-12-17', today)).toBe(3);
    expect(daysUntil('2026-12-13', today)).toBe(-1);
    expect(daysUntil('2027-01-01', today)).toBe(18);
  });

  it('unterscheidet abgelaufen, bald und später', () => {
    expect(expiryState('2026-12-13', today, 3)).toBe('expired');
    expect(expiryState('2026-12-14', today, 3)).toBe('soon');
    expect(expiryState('2026-12-17', today, 3)).toBe('soon');
    expect(expiryState('2026-12-18', today, 3)).toBeNull();
    expect(expiryState(null, today, 3)).toBeNull();
  });

  it('listet abgelaufene und bald ablaufende, frühestes MHD zuerst', () => {
    const list = expiringEntries(
      [
        entry('Joghurt', '2026-12-16'),
        entry('Reis', '2027-06-01'),
        entry('Sahne', '2026-12-10'),
        entry('Brot', null),
      ],
      today,
      3,
    );
    expect(list.map((e) => e.itemName)).toEqual(['Sahne', 'Joghurt']);
  });
});

describe('Leere Einträge und MHD', () => {
  const today = new Date(2026, 11, 14);
  const entries = (['available', 'low', 'empty'] as const).map((status) => ({
    id: status,
    itemName: status,
    status,
    bestBefore: '2026-12-13',
    locationId: null,
  }));

  it('meldet nur, was noch da oder knapp ist', () => {
    expect(expiringEntries(entries, today, 3).map((e) => e.id)).toEqual(['available', 'low']);
    expect(pantryCounts(entries, today, 3).expiring).toBe(2);
  });
});

describe('Lagerorte verwalten', () => {
  const locations = [
    { id: 'k', name: 'Kühlschrank', sortOrder: 0 },
    { id: 'v', name: 'Vorratsschrank', sortOrder: 4 },
  ];

  it('lehnt leere und doppelte Namen ab', () => {
    expect(checkLocationName('  ', locations)).toBe('empty');
    expect(checkLocationName('kühlschrank', locations)).toBe('duplicate');
    expect(checkLocationName('Keller', locations)).toBeNull();
  });

  it('erlaubt beim Umbenennen den eigenen Namen', () => {
    expect(checkLocationName('KÜHLSCHRANK', locations, 'k')).toBeNull();
    expect(checkLocationName('Vorratsschrank', locations, 'k')).toBe('duplicate');
  });

  it('hängt neue Lagerorte hinten an', () => {
    expect(nextSortOrder(locations)).toBe(5);
    expect(nextSortOrder([])).toBe(0);
  });
});

describe('pantryCounts', () => {
  const today = new Date(2026, 11, 14);
  const entry = (
    itemName: string,
    status: 'available' | 'low' | 'empty',
    bestBefore: string | null,
  ) => ({ id: itemName, itemName, status, bestBefore, locationId: null });

  it('zählt geführte, bald ablaufende und knappe oder leere Einträge', () => {
    const counts = pantryCounts(
      [
        entry('Milch', 'available', '2026-12-15'),
        entry('Sahne', 'low', '2026-12-10'),
        entry('Reis', 'empty', null),
        entry('Mehl', 'available', '2027-03-01'),
      ],
      today,
      3,
    );
    expect(counts).toEqual({ tracked: 4, expiring: 2, short: 2 });
  });

  it('zeigt hinter jeder Kennzahl genau die gezählten Einträge', () => {
    const entries = [
      entry('Milch', 'available', '2026-12-15'),
      entry('Sahne', 'low', '2026-12-10'),
      entry('Quark', 'empty', '2026-12-10'),
      entry('Mehl', 'available', null),
    ];
    const names = (filter: 'tracked' | 'expiring' | 'short') =>
      entriesOfCount(entries, filter, today, 3).map((e) => e.itemName);
    expect(names('tracked')).toEqual(['Milch', 'Sahne', 'Quark', 'Mehl']);
    expect(names('expiring')).toEqual(['Milch', 'Sahne']);
    expect(names('short')).toEqual(['Sahne', 'Quark']);
  });

  it('ist für einen leeren Vorrat überall null', () => {
    expect(pantryCounts([], today, 3)).toEqual({ tracked: 0, expiring: 0, short: 0 });
  });
});

describe('visiblePantry', () => {
  it('blendet nur Aufgebrauchtes aus, das nicht nachgekauft wird', () => {
    const entries = [
      { id: 'milch', status: 'empty' as const, autoAddToList: true },
      { id: 'filet', status: 'empty' as const, autoAddToList: false },
      { id: 'safran', status: 'low' as const, autoAddToList: false },
    ];
    expect(visiblePantry(entries).map((e) => e.id)).toEqual(['milch', 'safran']);
  });
});
