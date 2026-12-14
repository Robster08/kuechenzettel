import { describe, expect, it } from '@jest/globals';

import { toPatchFields } from '../outbox';
import { item, shoppingItem } from '../schema';

describe('toPatchFields', () => {
  it('übersetzt Schlüssel in die Spaltennamen von Postgres', () => {
    expect(
      toPatchFields(item, {
        id: 'i1',
        householdId: 'h1',
        name: 'Milch',
        nameNormalized: 'milch',
        trackInPantry: true,
      }),
    ).toEqual({
      id: 'i1',
      household_id: 'h1',
      name: 'Milch',
      name_normalized: 'milch',
      track_in_pantry: true,
    });
  });

  it('lässt nicht gesetzte Felder weg, behält aber null', () => {
    expect(toPatchFields(shoppingItem, { id: 's1', note: null, doneAt: undefined })).toEqual({
      id: 's1',
      note: null,
    });
  });

  it('schickt die vom Server gesetzten Spalten nicht mit', () => {
    const fields = toPatchFields(item, {
      id: 'i1',
      createdAt: 't0',
      updatedAt: 't1',
      updatedBy: 'u1',
    });
    expect(fields).toEqual({ id: 'i1', created_at: 't0' });
  });
});
