import { describe, expect, it } from '@jest/globals';

import { displayItemName, normalizeItemName } from '../names';

describe('normalizeItemName', () => {
  it('macht Groß-/Kleinschreibung und Leerzeichen einheitlich', () => {
    expect(normalizeItemName('  Milch ')).toBe('milch');
    expect(normalizeItemName('Rote   Bete')).toBe('rote bete');
  });

  it('vereinheitlicht Umlaute und ß', () => {
    expect(normalizeItemName('Möhren')).toBe('moehren');
    expect(normalizeItemName('Süßkartoffel')).toBe('suesskartoffel');
    expect(normalizeItemName('Moehren')).toBe(normalizeItemName('Möhren'));
  });

  it('führt Singular und Plural nicht zusammen', () => {
    expect(normalizeItemName('Tomate')).not.toBe(normalizeItemName('Tomaten'));
  });
});

describe('displayItemName', () => {
  it('schreibt den ersten Buchstaben groß und räumt Leerzeichen auf', () => {
    expect(displayItemName('  kokosmilch  ')).toBe('Kokosmilch');
    expect(displayItemName('rote   bete')).toBe('Rote bete');
  });
});
