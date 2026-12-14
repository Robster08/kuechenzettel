import { describe, expect, it } from '@jest/globals';

import { formatNote, isValidAmount, parseQuantity, suggestUnit } from '../quantity';

describe('parseQuantity', () => {
  it('erkennt Zahl und Einheit am Anfang, mit und ohne Leerzeichen', () => {
    expect(parseQuantity('500 g')).toEqual({ quantity: { amount: '500', unit: 'g' }, rest: null });
    expect(parseQuantity('2l')).toEqual({ quantity: { amount: '2', unit: 'l' }, rest: null });
    expect(parseQuantity('1.5 Liter')).toEqual({
      quantity: { amount: '1,5', unit: 'l' },
      rest: null,
    });
  });

  it('versteht Abkürzungen und eine bloße Zahl als Stück', () => {
    expect(parseQuantity('3 Stk.').quantity).toEqual({ amount: '3', unit: 'Stück' });
    expect(parseQuantity('2 Pck').quantity).toEqual({ amount: '2', unit: 'Packung' });
    expect(parseQuantity('6').quantity).toEqual({ amount: '6', unit: 'Stück' });
  });

  it('behält Freitext nach der Menge als Rest', () => {
    expect(parseQuantity('500 g Bio')).toEqual({
      quantity: { amount: '500', unit: 'g' },
      rest: 'Bio',
    });
  });

  it('lässt Spezifikationen ohne Menge als Rest stehen', () => {
    expect(parseQuantity('Bio')).toEqual({ quantity: null, rest: 'Bio' });
    expect(parseQuantity('2 Dosen')).toEqual({ quantity: null, rest: '2 Dosen' });
    expect(parseQuantity(null)).toEqual({ quantity: null, rest: null });
  });
});

describe('formatNote', () => {
  it('setzt Menge und Rest zusammen', () => {
    expect(formatNote({ amount: '1,5', unit: 'l' }, 'Bio')).toBe('1,5 l Bio');
    expect(formatNote({ amount: '2', unit: 'Stück' }, null)).toBe('2 Stück');
  });

  it('liefert null, wenn nichts übrig bleibt', () => {
    expect(formatNote(null, null)).toBeNull();
    expect(formatNote(null, '  ')).toBeNull();
    expect(formatNote(null, 'Bio')).toBe('Bio');
  });
});

describe('isValidAmount', () => {
  it('akzeptiert positive Zahlen mit Komma oder Punkt', () => {
    expect(isValidAmount('2')).toBe(true);
    expect(isValidAmount('1,5')).toBe(true);
    expect(isValidAmount('0.5')).toBe(true);
  });

  it('lehnt Leeres, Null und Text ab', () => {
    expect(isValidAmount('')).toBe(false);
    expect(isValidAmount('0')).toBe(false);
    expect(isValidAmount('zwei')).toBe(false);
  });
});

describe('suggestUnit', () => {
  it('nimmt die gemerkte Einheit zuerst', () => {
    expect(suggestUnit('Milch', 'Milchprodukte & Eier', 'Packung')).toBe('Packung');
  });

  it('rät aus dem Artikelnamen, auch als Teilwort', () => {
    expect(suggestUnit('Milch', 'Milchprodukte & Eier', null)).toBe('l');
    expect(suggestUnit('Orangensaft', null, null)).toBe('l');
    expect(suggestUnit('Hackfleisch', 'Fleisch & Fisch', null)).toBe('g');
    expect(suggestUnit('Kartoffeln', 'Obst & Gemüse', null)).toBe('kg');
  });

  it('rät aus der Kategorie, sonst Stück', () => {
    expect(suggestUnit('Lachs', 'Fleisch & Fisch', null)).toBe('g');
    expect(suggestUnit('Gouda', 'Käse & Aufschnitt', null)).toBe('g');
    expect(suggestUnit('Eier', 'Milchprodukte & Eier', null)).toBe('Stück');
    expect(suggestUnit('Tahini', null, null)).toBe('Stück');
  });
});
