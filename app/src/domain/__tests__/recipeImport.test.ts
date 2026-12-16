import { describe, expect, it } from '@jest/globals';

import { isEmptyRecipe, parseAiRecipe } from '../recipeImport';
import { draftFromParsed } from '../recipeText';

const answer = {
  title: 'Hähnchen-Pilz-Nudelauflauf',
  servings: 5,
  duration_minutes: 45,
  ingredients: [
    { name: 'Hähnchenbrust', quantity: '1 kg, Filet', optional: false },
    { name: 'Gouda', quantity: '200 g, gerieben, oder Mozzarella', optional: false },
    { name: '  ', quantity: '', optional: false },
    { name: 'Petersilie', quantity: '', optional: true },
  ],
  steps: ['Backofen vorheizen: 200 °C Ober-/Unterhitze.', '  ', 'Überbacken: 20–25 Minuten.'],
  notes: 'Für 4 Erwachsene und 2 Kinder',
};

describe('parseAiRecipe', () => {
  it('übernimmt die Antwort und macht Zahlen zu Text', () => {
    const recipe = parseAiRecipe(answer);
    expect(recipe).toEqual({
      title: 'Hähnchen-Pilz-Nudelauflauf',
      servings: '5',
      duration: '45',
      ingredients: [
        { name: 'Hähnchenbrust', quantity: '1 kg, Filet', optional: false },
        { name: 'Gouda', quantity: '200 g, gerieben, oder Mozzarella', optional: false },
        { name: 'Petersilie', quantity: '', optional: true },
      ],
      steps: ['Backofen vorheizen: 200 °C Ober-/Unterhitze.', 'Überbacken: 20–25 Minuten.'],
      notes: 'Für 4 Erwachsene und 2 Kinder',
    });
  });

  it('lässt unbekannte Portionen und Zeit (0) leer', () => {
    const recipe = parseAiRecipe({ ...answer, servings: 0, duration_minutes: 0 });
    expect(recipe?.servings).toBe('');
    expect(recipe?.duration).toBe('');
  });

  it.each([null, 'Text', { ...answer, title: 3 }, { ...answer, ingredients: [{ quantity: '1' }] }])(
    'lehnt unerwartete Form ab: %p',
    (value) => {
      expect(parseAiRecipe(value)).toBeNull();
    },
  );

  it('erkennt ein leeres Ergebnis', () => {
    const recipe = parseAiRecipe({ ...answer, title: '', ingredients: [], steps: [] });
    expect(recipe && isEmptyRecipe(recipe)).toBe(true);
    expect(isEmptyRecipe(parseAiRecipe(answer)!)).toBe(false);
  });

  it('ordnet die Katalognamen der KI den Artikeln zu', () => {
    const catalog = [
      { id: 'h', name: 'Hähnchenbrust', nameNormalized: 'haehnchenbrust' },
      { id: 'g', name: 'Gouda', nameNormalized: 'gouda' },
    ];
    const draft = draftFromParsed(parseAiRecipe(answer)!, catalog);
    expect(draft.ingredients.map((i) => [i.name, i.itemId])).toEqual([
      ['Hähnchenbrust', 'h'],
      ['Gouda', 'g'],
      ['Petersilie', null],
    ]);
  });
});
