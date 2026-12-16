import { describe, expect, it } from '@jest/globals';

import { de } from '../de';

/** „16.12.2026“ → sortierbarer Wert. */
function sortKey(date: string): string {
  const [day, month, year] = date.split('.');
  return `${year}-${month}-${day}`;
}

describe('Neuigkeiten', () => {
  const entries = de.releaseNotes.entries;

  it('hat Einträge mit gültigem Datum und mindestens einem Punkt', () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry.date).toMatch(/^\d{2}\.\d{2}\.\d{4}$/);
      expect(entry.items.length).toBeGreaterThan(0);
    }
  });

  it('zeigt die neuesten zuerst, jedes Datum nur einmal', () => {
    const keys = entries.map((e) => sortKey(e.date));
    expect(keys).toEqual([...new Set(keys)].sort().reverse());
  });
});
