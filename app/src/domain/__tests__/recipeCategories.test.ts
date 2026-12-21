import { describe, expect, it } from '@jest/globals';

import {
  availableFilter,
  cleanCategories,
  filterOptions,
  isQuick,
  matchesFilter,
  toggleCategory,
} from '../recipeCategories';

describe('cleanCategories', () => {
  it('behält nur bekannte Schlüssel, ohne Doppelte, in Listenreihenfolge', () => {
    expect(cleanCategories(['soup', 'unbekannt', 'main', 'soup'])).toEqual(['main', 'soup']);
  });

  it('macht aus Nicht-Arrays eine leere Liste', () => {
    expect(cleanCategories(null)).toEqual([]);
    expect(cleanCategories('main')).toEqual([]);
  });
});

describe('toggleCategory', () => {
  it('wählt an und sortiert nach der Liste', () => {
    expect(toggleCategory(['soup'], 'main')).toEqual(['main', 'soup']);
  });

  it('wählt ab', () => {
    expect(toggleCategory(['main', 'soup'], 'main')).toEqual(['soup']);
  });
});

describe('isQuick', () => {
  it('gilt bis 30 Minuten, ohne Zeit nicht', () => {
    expect(isQuick(30)).toBe(true);
    expect(isQuick(31)).toBe(false);
    expect(isQuick(null)).toBe(false);
  });
});

describe('matchesFilter', () => {
  const pasta = { categories: ['main' as const, 'pasta' as const], durationMinutes: 20 };

  it('Alle passt immer', () => {
    expect(matchesFilter(pasta, 'all')).toBe(true);
  });

  it('Kategorie und Schnell', () => {
    expect(matchesFilter(pasta, 'pasta')).toBe(true);
    expect(matchesFilter(pasta, 'soup')).toBe(false);
    expect(matchesFilter(pasta, 'quick')).toBe(true);
  });
});

describe('filterOptions', () => {
  it('zeigt nur Filter mit Treffern, mit Anzahl', () => {
    const recipes = [
      { categories: ['main' as const, 'pasta' as const], durationMinutes: 20 },
      { categories: ['main' as const], durationMinutes: 60 },
      { categories: [], durationMinutes: null },
    ];
    expect(filterOptions(recipes)).toEqual([
      { filter: 'all', count: 3 },
      { filter: 'quick', count: 1 },
      { filter: 'main', count: 2 },
      { filter: 'pasta', count: 1 },
    ]);
  });
});

describe('availableFilter', () => {
  it('fällt auf Alle zurück, wenn der Filter nicht mehr angeboten wird', () => {
    const options = [{ filter: 'all' as const }, { filter: 'main' as const }];
    expect(availableFilter('main', options)).toBe('main');
    expect(availableFilter('soup', options)).toBe('all');
  });
});
