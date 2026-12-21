import { describe, expect, it } from '@jest/globals';

import startdata from '../../db/startdata.json';
import { estimateBestBefore, estimateShelfLifeDays } from '../shelfLife';

describe('Haltbarkeit frischer Ware schätzen', () => {
  it('kennt typische frische Ware', () => {
    expect(estimateShelfLifeDays('Erdbeeren')).toBe(2);
    expect(estimateShelfLifeDays('Basilikum')).toBe(4);
    expect(estimateShelfLifeDays('Gurke')).toBe(5);
    expect(estimateShelfLifeDays('Petersilie')).toBe(5);
    expect(estimateShelfLifeDays('Tomaten')).toBe(7);
    expect(estimateShelfLifeDays('Karotten')).toBe(21);
  });

  it('vergleicht mit dem Wortende, ohne Groß-/Kleinschreibung und Umlaute', () => {
    expect(estimateShelfLifeDays('Cherrytomaten')).toBe(7);
    expect(estimateShelfLifeDays('Salatgurke')).toBe(5);
    expect(estimateShelfLifeDays('EISBERGSALAT')).toBe(5);
    expect(estimateShelfLifeDays('Frühlingszwiebeln')).toBe(7);
    expect(estimateShelfLifeDays('Möhren')).toBe(21);
  });

  it('nimmt den längsten Treffer', () => {
    expect(estimateShelfLifeDays('Heidelbeeren')).toBe(5); // nicht „beeren“ (2)
    expect(estimateShelfLifeDays('Schnittlauch')).toBe(5); // nicht „lauch“ (7)
    expect(estimateShelfLifeDays('Bärlauch')).toBe(3);
    expect(estimateShelfLifeDays('Knoblauch')).toBeNull();
    expect(estimateShelfLifeDays('Glühbirnen')).toBeNull(); // nicht „birnen“
  });

  it('schätzt nichts für Verarbeitetes und Unbekanntes', () => {
    for (const name of [
      'Tiefkühlspinat',
      'TK-Beeren',
      'Gehackte Tomaten',
      'Passierte Tomaten',
      'Getrocknete Tomaten',
      'Tomatenmark',
      'Gewürzgurken',
      'Essiggurken',
      'Rahmspinat',
      'Trockenpflaumen',
      'Paprikapulver',
      'Apfelsaft',
      'Kartoffeln',
      'Zwiebeln',
      'Thymian',
      'Milch',
      '',
    ]) {
      expect([name, estimateShelfLifeDays(name)]).toEqual([name, null]);
    }
  });

  it('schätzt in den Startdaten nur frisches Obst und Gemüse', () => {
    const estimated = startdata.items.flatMap((group) =>
      group.names
        .filter((name) => estimateShelfLifeDays(name) !== null)
        .map((name) => `${group.category}:${name}`),
    );
    expect(estimated.filter((entry) => !entry.startsWith('produce:'))).toEqual([]);
    expect(estimated).toEqual(
      expect.arrayContaining(['produce:Gurke', 'produce:Petersilie', 'produce:Tomaten']),
    );
  });

  it('rechnet das MHD ab heute, auch über den Monatswechsel', () => {
    expect(estimateBestBefore('Gurke', new Date(2026, 11, 29))).toBe('2027-01-03');
    expect(estimateBestBefore('Milch', new Date(2026, 11, 29))).toBeNull();
  });
});
