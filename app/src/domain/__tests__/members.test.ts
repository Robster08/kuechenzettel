import { describe, expect, it } from '@jest/globals';

import { memberColors } from '../members';

const PALETTE = ['blau', 'orange', 'grün'];

describe('memberColors', () => {
  it('vergibt Farben in Beitrittsreihenfolge, unabhängig von der Reihenfolge der Eingabe', () => {
    expect(
      memberColors(
        [
          { userId: 'p2', color: null, createdAt: '2026-12-02T00:00:00Z' },
          { userId: 'p1', color: null, createdAt: '2026-12-01T00:00:00Z' },
        ],
        PALETTE,
      ),
    ).toEqual({ p1: 'blau', p2: 'orange' });
  });

  it('nimmt eine selbst gewählte Farbe', () => {
    expect(
      memberColors(
        [{ userId: 'p1', color: '#123456', createdAt: '2026-12-01T00:00:00Z' }],
        PALETTE,
      ),
    ).toEqual({ p1: '#123456' });
  });

  it('fängt bei mehr Personen als Farben wieder vorne an', () => {
    const members = ['a', 'b', 'c', 'd'].map((userId, i) => ({
      userId,
      color: null,
      createdAt: `2026-12-0${i + 1}T00:00:00Z`,
    }));
    expect(memberColors(members, PALETTE).d).toBe('blau');
  });
});
