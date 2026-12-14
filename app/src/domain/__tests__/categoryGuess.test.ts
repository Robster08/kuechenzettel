import { describe, expect, it } from '@jest/globals';

import { CATEGORY_KEYWORDS, guessCategory, type CatalogEntry } from '../categoryGuess';
import { normalizeItemName } from '../names';

const keywordIds = Object.fromEntries(Object.keys(CATEGORY_KEYWORDS).map((k) => [k, `cat-${k}`]));

const catalog: CatalogEntry[] = [
  { nameNormalized: 'tomaten', categoryId: 'cat-produce', defaultLocationId: 'vorrat' },
  { nameNormalized: 'gurke', categoryId: 'cat-produce', defaultLocationId: 'kuehl' },
  { nameNormalized: 'zitronen', categoryId: 'cat-produce', defaultLocationId: 'kuehl' },
  { nameNormalized: 'reis', categoryId: 'cat-staples', defaultLocationId: 'vorrat' },
  { nameNormalized: 'milch', categoryId: 'cat-dairy', defaultLocationId: 'kuehl' },
  // Vom Haushalt umsortiert: Hummus unter Milchprodukte statt Käse & Aufschnitt.
  { nameNormalized: 'hummus', categoryId: 'cat-dairy', defaultLocationId: 'kuehl' },
  { nameNormalized: 'ohne kategorie', categoryId: null, defaultLocationId: null },
];

describe('Kategorie raten', () => {
  it('übernimmt Kategorie und Lagerort eines passenden Artikels', () => {
    expect(guessCategory('Kirschtomaten', catalog, keywordIds)).toEqual({
      categoryId: 'cat-produce',
      locationId: 'vorrat',
    });
  });

  it('fällt auf die Stichwortliste zurück, Lagerort = häufigster der Kategorie', () => {
    expect(guessCategory('Mango', catalog, keywordIds)).toEqual({
      categoryId: 'cat-produce',
      locationId: 'kuehl',
    });
    expect(guessCategory('Apfelschorle', catalog, keywordIds).categoryId).toBe('cat-drinks');
  });

  it('nimmt den längsten Treffer: Basmatireis ist Reis, nicht Eis', () => {
    expect(guessCategory('Basmatireis', catalog, keywordIds).categoryId).toBe('cat-staples');
    expect(guessCategory('Vanilleeis', catalog, keywordIds).categoryId).toBe('cat-frozen');
    expect(guessCategory('Eistee', catalog, keywordIds).categoryId).toBe('cat-drinks');
  });

  it('bevorzugt den Katalog bei gleich langem Treffer', () => {
    expect(guessCategory('Bio-Hummus', catalog, keywordIds).categoryId).toBe('cat-dairy');
  });

  it('erkennt Tiefkühl am Anfang', () => {
    expect(guessCategory('TK Himbeeren', catalog, keywordIds).categoryId).toBe('cat-frozen');
    expect(guessCategory('Tiefkühlgemüse', catalog, keywordIds).categoryId).toBe('cat-frozen');
  });

  it('rät nichts bei Unbekanntem, sehr kurzen Wortenden oder fehlender Kategorie', () => {
    expect(guessCategory('Grillanzünder', catalog, keywordIds)).toEqual({
      categoryId: null,
      locationId: null,
    });
    expect(guessCategory('Brei', catalog, keywordIds).categoryId).toBeNull();
    expect(guessCategory('Mango', catalog, { ...keywordIds, produce: null }).categoryId).toBeNull();
  });

  it('hat nur normalisierte Stichwörter ohne Dubletten über Kategorien hinweg', () => {
    const all = Object.values(CATEGORY_KEYWORDS).flat();
    for (const w of all) expect(normalizeItemName(w)).toBe(w);
    expect(new Set(all).size).toBe(all.length);
  });
});
