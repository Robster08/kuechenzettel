import { describe, expect, it } from '@jest/globals';

import {
  changedFields,
  checkRecipe,
  cookableIngredients,
  cookedStatusChanges,
  countAvailability,
  diffRows,
  emptyDraft,
  filledIngredients,
  filledSteps,
  filterRecipes,
  hasIngredient,
  ingredientAvailability,
  isMissing,
  moveInList,
  parseWholeNumber,
  preselectForList,
  recipeFields,
  recipeListChange,
  recipeNote,
  recipesForExpiring,
  summarizeRecipes,
  type DraftIngredient,
  type IngredientAvailability,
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
    ).toEqual({ title: 'Lasagne', servings: 4, durationMinutes: null, notes: null, tags: [] });
  });

  it('übernimmt die Kategorien als tags', () => {
    expect(
      recipeFields({ ...emptyDraft(), title: 'Lasagne', categories: ['main', 'pasta'] }).tags,
    ).toEqual(['main', 'pasta']);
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

  it('vergleicht Listen elementweise', () => {
    expect(changedFields({ tags: ['main'] }, { tags: ['main'] })).toEqual({});
    expect(changedFields({ tags: ['main'] }, { tags: ['main', 'soup'] })).toEqual({
      tags: ['main', 'soup'],
    });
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

  it('findet Rezepte auch über eine Zutat', () => {
    const withIngredients = [
      { title: 'Ofengemüse', ingredientNames: ['Paprika', 'Feta'] },
      { title: 'Lasagne', ingredientNames: ['Hackfleisch'] },
    ];
    expect(filterRecipes(withIngredients, 'feta').map((r) => r.title)).toEqual(['Ofengemüse']);
  });
});

describe('ingredientAvailability', () => {
  it('nimmt den Vorratsstatus, sonst „unbekannt“', () => {
    expect(ingredientAvailability(true, 'low')).toBe('low');
    expect(ingredientAvailability(true, null)).toBe('unknown');
  });

  it('nicht im Vorrat geführte Artikel bleiben außen vor', () => {
    expect(ingredientAvailability(false, 'empty')).toBe('untracked');
  });
});

describe('isMissing', () => {
  it('leer, knapp und unbekannt fehlen', () => {
    expect(
      ['available', 'low', 'empty', 'unknown', 'untracked'].filter((a) =>
        isMissing(a as IngredientAvailability),
      ),
    ).toEqual(['low', 'empty', 'unknown']);
  });
});

describe('countAvailability', () => {
  it('zählt da und fehlend ohne optionale und nicht geführte Zutaten', () => {
    expect(
      countAvailability([
        { availability: 'available', optional: false },
        { availability: 'empty', optional: false },
        { availability: 'unknown', optional: false },
        { availability: 'empty', optional: true },
        { availability: 'untracked', optional: false },
      ]),
    ).toEqual({ available: 1, missing: 2 });
  });
});

describe('summarizeRecipes', () => {
  it('ergänzt Zahl, Namen und fehlende Zutaten je Rezept', () => {
    const rows = [
      {
        recipeId: 'r1',
        name: 'Hackfleisch',
        optional: false,
        trackInPantry: true,
        pantryStatus: 'empty' as const,
      },
      { recipeId: 'r1', name: 'Ricotta', optional: true, trackInPantry: true, pantryStatus: null },
      {
        recipeId: 'r2',
        name: 'Reis',
        optional: false,
        trackInPantry: true,
        pantryStatus: 'available' as const,
      },
    ];
    expect(summarizeRecipes([{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }], rows)).toEqual([
      { id: 'r1', ingredientCount: 2, ingredientNames: ['Hackfleisch', 'Ricotta'], missing: 1 },
      { id: 'r2', ingredientCount: 1, ingredientNames: ['Reis'], missing: 0 },
      { id: 'r3', ingredientCount: 0, ingredientNames: [], missing: 0 },
    ]);
  });
});

describe('preselectForList', () => {
  it('wählt fehlende Pflicht-Zutaten vor', () => {
    expect(preselectForList('empty', false)).toBe(true);
    expect(preselectForList('low', false)).toBe(true);
    expect(preselectForList('unknown', false)).toBe(true);
  });

  it('wählt vorhandene, nicht geführte und optionale Zutaten nicht vor', () => {
    expect(preselectForList('available', false)).toBe(false);
    expect(preselectForList('untracked', false)).toBe(false);
    expect(preselectForList('empty', true)).toBe(false);
  });
});

describe('recipeNote', () => {
  it('verbindet Menge und Rezeptname', () => {
    expect(recipeNote('500 g', 'Lasagne')).toBe('500 g · Lasagne');
  });

  it('nimmt ohne Menge nur den Rezeptnamen', () => {
    expect(recipeNote(null, 'Lasagne')).toBe('Lasagne');
    expect(recipeNote('  ', ' Lasagne ')).toBe('Lasagne');
  });
});

describe('recipeListChange', () => {
  it('legt einen fehlenden Eintrag an', () => {
    expect(recipeListChange(null, '500 g · Lasagne')).toEqual({
      kind: 'create',
      note: '500 g · Lasagne',
    });
  });

  it('öffnet erledigte und entfernte Einträge mit Quelle Rezept und neuer Spezifikation', () => {
    for (const state of ['done', 'removed'] as const) {
      expect(recipeListChange({ state, note: '2 l', source: 'manual' }, 'Lasagne')).toEqual({
        kind: 'update',
        changes: { state: 'open', note: 'Lasagne', source: 'recipe' },
      });
    }
  });

  it('hängt bei offenen Einträgen die Spezifikation an und behält die Quelle', () => {
    expect(
      recipeListChange(
        { state: 'open', note: '200 g · Salat', source: 'manual' },
        '500 g · Lasagne',
      ),
    ).toEqual({ kind: 'update', changes: { note: '200 g · Salat; 500 g · Lasagne' } });
  });

  it('ändert nichts, wenn dieselbe Spezifikation schon dasteht', () => {
    expect(
      recipeListChange(
        { state: 'open', note: '500 g · Lasagne', source: 'recipe' },
        '500 g · Lasagne',
      ),
    ).toEqual({ kind: 'none' });
  });

  it('macht aus einem automatischen Vorrat-Eintrag einen Rezept-Eintrag', () => {
    expect(recipeListChange({ state: 'open', note: null, source: 'pantry' }, 'Lasagne')).toEqual({
      kind: 'update',
      changes: { note: 'Lasagne', source: 'recipe' },
    });
  });
});

describe('cookableIngredients', () => {
  it('bietet nur Zutaten an, die im Vorrat stehen – jede nur einmal', () => {
    const rows = [
      { id: 'a', pantryItemId: 'p1', availability: 'available' as IngredientAvailability },
      { id: 'b', pantryItemId: null, availability: 'unknown' as IngredientAvailability },
      { id: 'c', pantryItemId: 'p2', availability: 'untracked' as IngredientAvailability },
      { id: 'd', pantryItemId: 'p3', availability: 'empty' as IngredientAvailability },
      { id: 'e', pantryItemId: 'p1', availability: 'available' as IngredientAvailability },
    ];
    expect(cookableIngredients(rows).map((r) => r.id)).toEqual(['a', 'd']);
  });
});

describe('cookedStatusChanges', () => {
  const ingredients = [
    { pantryItemId: 'p1', availability: 'available' as const },
    { pantryItemId: 'p2', availability: 'low' as const },
    { pantryItemId: 'p3', availability: 'empty' as const },
  ];

  it('ändert ohne Wahl nichts (Vorauswahl: keine)', () => {
    expect(cookedStatusChanges(ingredients, {})).toEqual([]);
  });

  it('übernimmt nur Wahlen, die den Status wirklich ändern', () => {
    expect(cookedStatusChanges(ingredients, { p1: 'low', p2: 'empty', p3: 'empty' })).toEqual([
      { pantryItemId: 'p1', status: 'low' },
      { pantryItemId: 'p2', status: 'empty' },
    ]);
  });

  it('ignoriert Wahlen für Zutaten, die nicht angeboten wurden', () => {
    expect(cookedStatusChanges(ingredients, { fremd: 'empty' })).toEqual([]);
  });
});

describe('Damit kochen', () => {
  const recipes = [
    { id: 'r1', title: 'Tzatziki', ingredientNames: ['Gurke', 'Joghurt', 'Dill'] },
    { id: 'r2', title: 'Bauernsalat', ingredientNames: ['Gurke', 'Tomaten', 'Feta', 'Basilikum'] },
    { id: 'r3', title: 'Linsencurry', ingredientNames: ['Linsen', 'Kokosmilch'] },
    { id: 'r4', title: 'Caprese', ingredientNames: ['Tomaten', 'Mozzarella', 'Basilikum'] },
  ];
  const expiring = [
    { itemName: 'Gurke', bestBefore: '2026-12-26' },
    { itemName: 'Basilikum', bestBefore: '2026-12-25' },
    { itemName: 'Tomaten', bestBefore: '2026-12-28' },
  ];

  it('nimmt nur Rezepte mit bald ablaufenden Zutaten, die mit den meisten zuerst', () => {
    const result = recipesForExpiring(recipes, expiring);
    expect(result.map((r) => r.id)).toEqual(['r2', 'r4', 'r1']);
  });

  it('nennt die verbrauchten Artikel, früheste MHD zuerst', () => {
    const [salad] = recipesForExpiring(recipes, expiring);
    expect(salad.uses).toEqual(['Basilikum', 'Gurke', 'Tomaten']);
    expect(salad.title).toBe('Bauernsalat');
  });

  it('bei gleich vielen Treffern zuerst das früheste MHD, dann der Titel', () => {
    const result = recipesForExpiring(
      [
        { id: 'a', title: 'B-Rezept', ingredientNames: ['Gurke'] },
        { id: 'b', title: 'A-Rezept', ingredientNames: ['Gurke'] },
        { id: 'c', title: 'Z-Rezept', ingredientNames: ['Basilikum'] },
      ],
      expiring,
    );
    expect(result.map((r) => r.id)).toEqual(['c', 'b', 'a']);
  });

  it('vergleicht Namen ohne Groß-/Kleinschreibung', () => {
    const result = recipesForExpiring(
      [{ id: 'x', title: 'X', ingredientNames: ['gurke'] }],
      [{ itemName: 'Gurke', bestBefore: null }],
    );
    expect(result).toHaveLength(1);
  });

  it('ohne bald Ablaufendes gibt es nichts', () => {
    expect(recipesForExpiring(recipes, [])).toEqual([]);
  });
});
