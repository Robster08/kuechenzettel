import { describe, expect, it } from '@jest/globals';

import { clampServings, scaleQuantity, servingsFactor } from '../servings';

describe('Portionen umrechnen', () => {
  it('rechnet die Zahl am Anfang um und lässt den Rest stehen', () => {
    expect(scaleQuantity('500 g', 1.5)).toBe('750 g');
    expect(scaleQuantity('1 Dose', 1.5)).toBe('1,5 Dose');
    expect(scaleQuantity('1 Dose', 0.5)).toBe('0,5 Dose');
    expect(scaleQuantity('2, rot', 1.5)).toBe('3, rot');
    expect(scaleQuantity('500g', 0.5)).toBe('250g');
    expect(scaleQuantity('1,5 l', 2)).toBe('3 l');
  });

  it('rundet wie beim Abmessen', () => {
    expect(scaleQuantity('500 g', 2 / 3)).toBe('330 g');
    expect(scaleQuantity('40 g', 1 / 3)).toBe('13 g');
    expect(scaleQuantity('2 EL', 1 / 3)).toBe('0,7 EL');
    expect(scaleQuantity('1 Prise', 0.01)).toBe('0,1 Prise');
  });

  it('behält Brüche als Brüche', () => {
    expect(scaleQuantity('1/2 TL', 1.5)).toBe('3/4 TL');
    expect(scaleQuantity('½ TL', 0.5)).toBe('1/4 TL');
    expect(scaleQuantity('1 1/2 Tassen', 2)).toBe('3 Tassen');
    expect(scaleQuantity('1½ Tassen', 1.5)).toBe('2 1/4 Tassen');
    expect(scaleQuantity('¾ l', 4 / 3)).toBe('1 l');
  });

  it('rechnet beide Enden einer Spanne um', () => {
    expect(scaleQuantity('2–3 Zehen', 1.5)).toBe('3–4,5 Zehen');
    expect(scaleQuantity('2-3 Zehen', 0.5)).toBe('1–1,5 Zehen');
  });

  it('versteht den Tausenderpunkt', () => {
    expect(scaleQuantity('1.000 g', 0.5)).toBe('500 g');
  });

  it('lässt Mengen ohne Zahl und Faktor 1 unverändert', () => {
    expect(scaleQuantity('eine Prise', 2)).toBe('eine Prise');
    expect(scaleQuantity('etwas', 2)).toBe('etwas');
    expect(scaleQuantity(null, 2)).toBeNull();
    expect(scaleQuantity('1/2 TL', 1)).toBe('1/2 TL');
  });

  it('berechnet den Faktor nur mit Portionen im Rezept', () => {
    expect(servingsFactor(4, 6)).toBe(1.5);
    expect(servingsFactor(null, 6)).toBe(1);
    expect(servingsFactor(4, null)).toBe(1);
  });

  it('begrenzt die Portionszahl', () => {
    expect(clampServings(0)).toBe(1);
    expect(clampServings(25)).toBe(20);
    expect(clampServings(3)).toBe(3);
  });
});
