import { describe, expect, it } from '@jest/globals';

import { perItemId } from '../ids';

const household = '11111111-1111-4111-8111-111111111111';
const item = '22222222-2222-4222-8222-222222222222';

describe('perItemId', () => {
  it('ist deterministisch: zwei Geräte berechnen dieselbe ID', () => {
    expect(perItemId('shopping_item', household, item)).toBe(
      perItemId('shopping_item', household, item),
    );
  });

  it('unterscheidet Listen- und Vorratseintrag desselben Artikels', () => {
    expect(perItemId('shopping_item', household, item)).not.toBe(
      perItemId('pantry_item', household, item),
    );
  });

  it('liefert eine gültige UUID', () => {
    expect(perItemId('pantry_item', household, item)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});
