import { describe, expect, it } from '@jest/globals';

import { missingIngredients, parseAiSuggestions, type ItemStock } from '../recipeSuggest';

const suggestion = {
  title: 'Spinat-Feta-Pfanne',
  reason: '  Verbraucht den Spinat (MHD morgen). ',
  servings: 2,
  duration_minutes: 25,
  ingredients: [
    { name: 'Spinat', quantity: '300 g', optional: false },
    { name: 'Feta', quantity: '200 g', optional: false },
  ],
  steps: ['Spinat waschen.', 'Alles in der Pfanne garen.'],
  notes: '',
};

describe('parseAiSuggestions', () => {
  it('übernimmt Rezept und Begründung', () => {
    const [first] = parseAiSuggestions([suggestion]) ?? [];
    expect(first.reason).toBe('Verbraucht den Spinat (MHD morgen).');
    expect(first.recipe.title).toBe('Spinat-Feta-Pfanne');
    expect(first.recipe.servings).toBe('2');
    expect(first.recipe.ingredients).toHaveLength(2);
  });

  it('lässt kaputte oder leere Vorschläge weg', () => {
    const result = parseAiSuggestions([
      suggestion,
      { title: 'Nur Titel' },
      { ...suggestion, title: '', ingredients: [], steps: [] },
      null,
    ]);
    expect(result).toHaveLength(1);
  });

  it('gibt null zurück, wenn die Antwort keine Liste ist', () => {
    expect(parseAiSuggestions(undefined)).toBeNull();
    expect(parseAiSuggestions({ suggestions: [] })).toBeNull();
  });
});

describe('missingIngredients', () => {
  const stock = new Map<string, ItemStock>([
    ['spinat', { trackInPantry: true, status: 'available' }],
    ['feta', { trackInPantry: true, status: 'low' }],
    ['milch', { trackInPantry: true, status: null }],
    ['salz', { trackInPantry: false, status: null }],
  ]);

  it('meldet knapp, nicht im Vorrat und unbekannte Artikel', () => {
    expect(
      missingIngredients(
        [
          { itemId: 'spinat', name: 'Spinat', optional: false },
          { itemId: 'feta', name: 'Feta', optional: false },
          { itemId: 'milch', name: 'Milch', optional: false },
          { itemId: null, name: 'Halloumi', optional: false },
        ],
        stock,
      ),
    ).toEqual(['Feta', 'Milch', 'Halloumi']);
  });

  it('ignoriert optionale und nicht geführte Zutaten', () => {
    expect(
      missingIngredients(
        [
          { itemId: 'salz', name: 'Salz', optional: false },
          { itemId: null, name: 'Chili', optional: true },
        ],
        stock,
      ),
    ).toEqual([]);
  });
});
