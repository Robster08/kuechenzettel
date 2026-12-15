import { describe, expect, it } from '@jest/globals';

import {
  changedFields,
  checkRecipe,
  diffRows,
  emptyDraft,
  filledIngredients,
  filledSteps,
  filterRecipes,
  hasIngredient,
  moveInList,
  parseWholeNumber,
  recipeFields,
  type DraftIngredient,
} from '../recipes';

function ingredient(over: Partial<DraftIngredient>): DraftIngredient {
  return {
    key: 'k',
    id: null,
    itemId: null,
    name: 'Zwiebel',
    quantity: '',
    optional: false,
    ...over,
  };
}

describe('parseWholeNumber', () => {
  it('liest ganze Zahlen ab dem Minimum', () => {
    expect(parseWholeNumber(' 4 ', 1)).toBe(4);
    expect(parseWholeNumber('0', 0)).toBe(0);
  });

  it('leer heißt „nicht angegeben“', () => {
    expect(parseWholeNumber('  ', 1)).toBeNull();
  });

  it('lehnt Kommazahlen, Text und Werte unter dem Minimum ab', () => {
    expect(parseWholeNumber('2,5', 1)).toBeUndefined();
    expect(parseWholeNumber('vier', 1)).toBeUndefined();
    expect(parseWholeNumber('0', 1)).toBeUndefined();
    expect(parseWholeNumber('-3', 0)).toBeUndefined();
  });
});

describe('checkRecipe', () => {
  it('verlangt einen Titel', () => {
    expect(checkRecipe(emptyDraft())).toEqual(['titleEmpty']);
    expect(checkRecipe({ ...emptyDraft(), title: 'Lasagne' })).toEqual([]);
  });

  it('meldet ungültige Portionen und Zeit', () => {
    expect(checkRecipe({ ...emptyDraft(), title: 'X', servings: '0', duration: 'lang' })).toEqual([
      'servingsInvalid',
      'durationInvalid',
    ]);
  });
});

describe('recipeFields', () => {
  it('trimmt und macht leere Felder zu null', () => {
    expect(
      recipeFields({
        ...emptyDraft(),
        title: ' Lasagne ',
        servings: '4',
        duration: '',
        notes: ' ',
      }),
    ).toEqual({ title: 'Lasagne', servings: 4, durationMinutes: null, notes: null });
  });
});

describe('leere Zeilen', () => {
  it('werden nicht gespeichert', () => {
    const draft = {
      ...emptyDraft(),
      ingredients: [ingredient({ name: ' ' }), ingredient({ name: 'Salz' })],
      steps: [
        { key: 'a', id: null, text: 'Kochen' },
        { key: 'b', id: null, text: '  ' },
      ],
    };
    expect(filledIngredients(draft).map((i) => i.name)).toEqual(['Salz']);
    expect(filledSteps(draft).map((s) => s.text)).toEqual(['Kochen']);
  });
});

describe('hasIngredient', () => {
  const draft = { ...emptyDraft(), ingredients: [ingredient({ itemId: 'i1', name: 'Möhre' })] };

  it('erkennt denselben Artikel per Id oder Namen', () => {
    expect(hasIngredient(draft, 'i1', 'egal')).toBe(true);
    expect(hasIngredient(draft, null, 'möhre')).toBe(true);
    expect(hasIngredient(draft, 'i2', 'Lauch')).toBe(false);
  });
});

describe('moveInList', () => {
  it('verschiebt innerhalb der Grenzen', () => {
    expect(moveInList(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveInList(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
  });

  it('lässt die Liste am Rand unverändert', () => {
    const list = ['a', 'b'];
    expect(moveInList(list, 0, -1)).toBe(list);
    expect(moveInList(list, 1, 1)).toBe(list);
  });
});

describe('changedFields', () => {
  it('liefert nur geänderte Felder', () => {
    expect(changedFields({ a: 1, b: 'x', c: null }, { a: 1, b: 'y', c: null })).toEqual({ b: 'y' });
  });
});

describe('diffRows', () => {
  const existing = [
    { id: 's1', sortOrder: 0, text: 'Zwiebeln schneiden' },
    { id: 's2', sortOrder: 1, text: 'Anbraten' },
    { id: 's3', sortOrder: 2, text: 'Abschmecken' },
  ];

  it('schreibt nichts, wenn nichts geändert wurde', () => {
    expect(
      diffRows(
        existing,
        existing.map(({ id, text }) => ({ id, text })),
      ),
    ).toEqual({
      insert: [],
      update: [],
      remove: [],
    });
  });

  it('erkennt neue, geänderte, verschobene und entfernte Zeilen', () => {
    const wanted = [
      { id: 's2', text: 'Scharf anbraten' },
      { id: 's1', text: 'Zwiebeln schneiden' },
      { id: null, text: 'Servieren' },
    ];
    expect(diffRows(existing, wanted)).toEqual({
      insert: [{ text: 'Servieren', sortOrder: 2 }],
      update: [
        { id: 's2', changes: { text: 'Scharf anbraten', sortOrder: 0 } },
        { id: 's1', changes: { sortOrder: 1 } },
      ],
      remove: ['s3'],
    });
  });

  it('behandelt unbekannte Ids als neu', () => {
    expect(diffRows([], [{ id: 'x', text: 'A' }]).insert).toEqual([{ text: 'A', sortOrder: 0 }]);
  });
});

describe('filterRecipes', () => {
  const recipes = [{ title: 'Lasagne' }, { title: 'Käsespätzle' }, { title: 'Linsensuppe' }];

  it('sucht im Titel, unabhängig von Groß-/Kleinschreibung und Umlauten', () => {
    expect(filterRecipes(recipes, 'kaese').map((r) => r.title)).toEqual(['Käsespätzle']);
    expect(filterRecipes(recipes, 'L').map((r) => r.title)).toEqual([
      'Lasagne',
      'Käsespätzle',
      'Linsensuppe',
    ]);
    expect(filterRecipes(recipes, '')).toBe(recipes);
  });
});
