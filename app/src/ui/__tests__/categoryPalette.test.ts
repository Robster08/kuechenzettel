import { describe, expect, it } from '@jest/globals';

import { categoryTint } from '../categoryPalette';

describe('categoryTint', () => {
  it('gibt je Position eine eigene Farbe, hell und dunkel verschieden', () => {
    const first = categoryTint(0, false);
    expect(first).not.toBeNull();
    expect(categoryTint(1, false)).not.toEqual(first);
    expect(categoryTint(0, true)).not.toEqual(first);
  });

  it('wiederholt die Farben nach acht Bereichen', () => {
    expect(categoryTint(8, false)).toEqual(categoryTint(0, false));
  });

  it('hat für Einträge ohne Bereich keine Farbe', () => {
    expect(categoryTint(null, false)).toBeNull();
    expect(categoryTint(-1, true)).toBeNull();
  });
});
