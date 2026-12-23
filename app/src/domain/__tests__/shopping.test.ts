import { describe, expect, it } from '@jest/globals';

import {
  chunkRows,
  moveCategory,
  recentCutoff,
  recentTapAction,
  topSuggestions,
  UNDO_WINDOW_MS,
  appendNote,
  decideAdd,
  editDistance,
  groupByCategory,
  importUndoChange,
  noteAfterAdd,
  pantryEffectOfCheckOff,
  parseQuickInput,
  searchItems,
  type SearchableItem,
} from '../shopping';

describe('parseQuickInput', () => {
  const known = ['milch', 'rote bete', 'gehackte tomaten'];

  it('trennt einen bekannten Artikel von der Spezifikation', () => {
    expect(parseQuickInput('Milch 2 l', known)).toEqual({ name: 'Milch', note: '2 l' });
    expect(parseQuickInput('milch fettarm', known)).toEqual({ name: 'milch', note: 'fettarm' });
  });

  it('nimmt den längsten bekannten Namen aus mehreren Wörtern', () => {
    expect(parseQuickInput('Rote Bete 500 g', known)).toEqual({ name: 'Rote Bete', note: '500 g' });
    expect(parseQuickInput('Gehackte Tomaten 2 Dosen', known)).toEqual({
      name: 'Gehackte Tomaten',
      note: '2 Dosen',
    });
  });

  it('beginnt bei unbekannten Artikeln die Spezifikation mit der ersten Zahl', () => {
    expect(parseQuickInput('Kokosmilch 2 Dosen', known)).toEqual({
      name: 'Kokosmilch',
      note: '2 Dosen',
    });
    expect(parseQuickInput('Grüner Spargel 500g', known)).toEqual({
      name: 'Grüner Spargel',
      note: '500g',
    });
  });

  it('nimmt sonst alles als Namen', () => {
    expect(parseQuickInput('  Grüner   Spargel ', known)).toEqual({
      name: 'Grüner Spargel',
      note: null,
    });
    expect(parseQuickInput('7up', known)).toEqual({ name: '7up', note: null });
    expect(parseQuickInput('   ', known)).toEqual({ name: '', note: null });
  });
});

describe('searchItems', () => {
  const item = (name: string, purchaseCount = 0): SearchableItem => ({
    id: name,
    name,
    nameNormalized: name.toLowerCase().replace('ä', 'ae').replace('ü', 'ue'),
    purchaseCount,
  });
  const items = [
    item('Tomaten'),
    item('Tomatenmark'),
    item('Gehackte Tomaten'),
    item('Passierte Tomaten', 5),
    item('Milch'),
    item('Hafermilch'),
    item('Kokosmilch'),
    item('Äpfel'),
  ];
  const names = (query: string) => searchItems(query, items).map((i) => i.name);

  it('sortiert Anfang vor Wortanfang, häufig gekauft zuerst', () => {
    expect(names('tom')).toEqual([
      'Tomaten',
      'Tomatenmark',
      'Passierte Tomaten',
      'Gehackte Tomaten',
    ]);
  });

  it('findet Teilwörter', () => {
    expect(names('milch')).toEqual(['Milch', 'Hafermilch', 'Kokosmilch']);
  });

  it('verzeiht einen Tippfehler', () => {
    expect(names('Tomte')).toContain('Tomaten');
    expect(names('Mlich')).toContain('Milch');
  });

  it('findet Umlaute auch in Ersatzschreibweise', () => {
    expect(names('äpf')).toEqual(['Äpfel']);
    expect(names('aepf')).toEqual(['Äpfel']);
  });

  it('liefert bei leerer Eingabe nichts und begrenzt die Anzahl', () => {
    expect(names('  ')).toEqual([]);
    expect(searchItems('a', items, 2)).toHaveLength(2);
  });
});

describe('editDistance', () => {
  it('zählt Einfügen, Löschen, Ersetzen und Vertauschen je einmal', () => {
    expect(editDistance('tomte', 'tomate')).toBe(1);
    expect(editDistance('milch', 'mlich')).toBe(1);
    expect(editDistance('milch', 'milk')).toBe(2);
    expect(editDistance('', 'abc')).toBe(3);
  });
});

describe('appendNote', () => {
  it('hängt an und vermeidet Doppelte', () => {
    expect(appendNote(null, '2 l')).toBe('2 l');
    expect(appendNote('2 l', null)).toBe('2 l');
    expect(appendNote('200 g', 'Lasagne')).toBe('200 g; Lasagne');
    expect(appendNote('200 g; Lasagne', 'Lasagne')).toBe('200 g; Lasagne');
    expect(appendNote('1 l', '1 l; 2 l;')).toBe('1 l; 2 l');
  });

  it('ergänzt nur offene Einträge', () => {
    expect(noteAfterAdd({ state: 'open', note: '1 l' }, '2 l')).toBe('1 l; 2 l');
    expect(noteAfterAdd({ state: 'done', note: '1 l' }, '2 l')).toBe('2 l');
    expect(noteAfterAdd({ state: 'done', note: '1 l' }, null)).toBeNull();
    expect(noteAfterAdd(null, '2 l')).toBe('2 l');
  });
});

describe('decideAdd', () => {
  it('legt einen fehlenden Eintrag an', () => {
    expect(decideAdd(null, '2 l')).toEqual({ kind: 'create', note: '2 l' });
  });

  it('öffnet erledigte oder entfernte Einträge wieder, mit neuer Spezifikation', () => {
    expect(decideAdd({ state: 'done', note: 'alt' }, null)).toEqual({ kind: 'reopen', note: null });
    expect(decideAdd({ state: 'removed', note: null }, '1 kg')).toEqual({
      kind: 'reopen',
      note: '1 kg',
    });
  });

  it('legt offene Einträge nicht doppelt an, ergänzt aber die Spezifikation', () => {
    expect(decideAdd({ state: 'open', note: null }, null)).toEqual({
      kind: 'alreadyOpen',
      note: null,
      noteChanged: false,
    });
    expect(decideAdd({ state: 'open', note: '1 l' }, 'Bio')).toEqual({
      kind: 'alreadyOpen',
      note: '1 l; Bio',
      noteChanged: true,
    });
  });
});

describe('groupByCategory', () => {
  const categories = [
    { id: 'c2', name: 'Milchprodukte', sortOrder: 2 },
    { id: 'c1', name: 'Obst & Gemüse', sortOrder: 1 },
  ];
  const entry = (itemName: string, categoryId: string | null) => ({
    id: itemName,
    itemName,
    note: null,
    categoryId,
  });

  it('sortiert nach Kategorie-Reihenfolge, innen alphabetisch, Unbekanntes ans Ende', () => {
    const sections = groupByCategory(
      [
        entry('Milch', 'c2'),
        entry('Zwiebeln', 'c1'),
        entry('Grillkohle', null),
        entry('Äpfel', 'c1'),
        entry('Alt', 'gelöscht'),
      ],
      categories,
      'Sonstiges',
    );
    expect(sections.map((s) => [s.title, s.data.map((e) => e.itemName)])).toEqual([
      ['Obst & Gemüse', ['Äpfel', 'Zwiebeln']],
      ['Milchprodukte', ['Milch']],
      ['Sonstiges', ['Alt', 'Grillkohle']],
    ]);
  });

  it('liefert für eine leere Liste keine Abschnitte', () => {
    expect(groupByCategory([], categories, 'Sonstiges')).toEqual([]);
  });
});

describe('pantryEffectOfCheckOff', () => {
  const tracked = { trackInPantry: true, defaultLocationId: 'fridge' };

  it('legt einen fehlenden Vorratseintrag am Standard-Lagerort an', () => {
    expect(pantryEffectOfCheckOff(tracked, null)).toEqual({ kind: 'create', locationId: 'fridge' });
    expect(
      pantryEffectOfCheckOff(tracked, { status: 'empty', deletedAt: '2026-01-01T00:00:00Z' }),
    ).toEqual({ kind: 'create', locationId: 'fridge' });
  });

  it('merkt sich den vorherigen Status für Rückgängig', () => {
    expect(pantryEffectOfCheckOff(tracked, { status: 'low', deletedAt: null })).toEqual({
      kind: 'update',
      previousStatus: 'low',
    });
  });

  it('lässt Artikel ohne Vorratsführung in Ruhe', () => {
    expect(pantryEffectOfCheckOff({ trackInPantry: false, defaultLocationId: null }, null)).toEqual(
      { kind: 'none' },
    );
  });
});

describe('moveCategory', () => {
  const cats = [
    { id: 'obst', name: 'Obst', sortOrder: 0 },
    { id: 'brot', name: 'Brot', sortOrder: 1 },
    { id: 'kuehl', name: 'Kühlregal', sortOrder: 2 },
  ];

  it('tauscht mit dem Nachbarn und meldet nur geänderte Kategorien', () => {
    expect(moveCategory(cats, 'kuehl', -1)).toEqual([
      { id: 'kuehl', sortOrder: 1 },
      { id: 'brot', sortOrder: 2 },
    ]);
  });

  it('macht am Rand nichts', () => {
    expect(moveCategory(cats, 'obst', -1)).toEqual([]);
    expect(moveCategory(cats, 'kuehl', 1)).toEqual([]);
    expect(moveCategory(cats, 'gibt-es-nicht', 1)).toEqual([]);
  });

  it('nummeriert doppelte Werte durch', () => {
    const same = cats.map((c) => ({ ...c, sortOrder: 5 }));
    // Bei Gleichstand alphabetisch: Brot, Kühlregal, Obst → Obst nach oben.
    expect(moveCategory(same, 'obst', -1)).toEqual([
      { id: 'brot', sortOrder: 0 },
      { id: 'obst', sortOrder: 1 },
      { id: 'kuehl', sortOrder: 2 },
    ]);
  });
});

describe('recentCutoff', () => {
  it('liegt 30 Tage zurück, am Tagesbeginn', () => {
    const cutoff = new Date(recentCutoff(new Date(2026, 11, 14, 15, 30)));
    expect(cutoff.getFullYear()).toBe(2026);
    expect(cutoff.getMonth()).toBe(10);
    expect(cutoff.getDate()).toBe(14);
    expect(cutoff.getHours()).toBe(0);
  });
});

describe('recentTapAction', () => {
  const now = 1_000_000_000;

  it('nimmt ein gerade erst abgehaktes Abhaken zurück', () => {
    expect(recentTapAction(now - 60_000, now)).toBe('undo');
    expect(recentTapAction(now - UNDO_WINDOW_MS, now)).toBe('undo');
  });

  it('öffnet ältere oder fremde Einträge wieder', () => {
    expect(recentTapAction(now - UNDO_WINDOW_MS - 1, now)).toBe('reopen');
    expect(recentTapAction(null, now)).toBe('reopen');
  });
});

describe('topSuggestions', () => {
  const catalog = [
    { id: 'milch', name: 'Milch', purchaseCount: 5 },
    { id: 'brot', name: 'Brot', purchaseCount: 5 },
    { id: 'eier', name: 'Eier', purchaseCount: 2 },
    { id: 'salz', name: 'Salz', purchaseCount: 0 },
  ];

  it('nimmt die häufigsten, bei Gleichstand alphabetisch, ohne offene und nie gekaufte', () => {
    expect(topSuggestions(catalog, ['milch']).map((i) => i.id)).toEqual(['brot', 'eier']);
    expect(topSuggestions(catalog, []).map((i) => i.id)).toEqual(['brot', 'milch', 'eier']);
  });

  it('begrenzt die Anzahl', () => {
    expect(topSuggestions(catalog, [], 1).map((i) => i.id)).toEqual(['brot']);
  });
});

describe('importUndoChange', () => {
  const after = { state: 'open' as const, note: '500 g' };
  const before = {
    state: 'done' as const,
    note: '1 kg',
    source: 'recipe' as const,
    recipeId: 'r1',
    addedBy: 'u1',
    doneAt: '2026-12-18T10:00:00.000Z',
    doneBy: 'u2',
    deletedAt: null,
  };

  it('entfernt Einträge, die erst durch den Import entstanden sind', () => {
    expect(importUndoChange(null, after, after)).toEqual({ state: 'removed' });
  });

  it('stellt wieder geöffnete Einträge vollständig wieder her', () => {
    expect(importUndoChange(before, after, after)).toEqual(before);
  });

  it('nimmt bei schon offenen Einträgen nur die ergänzte Menge zurück', () => {
    const open = { ...before, state: 'open' as const, note: 'Bio', doneAt: null, doneBy: null };
    expect(
      importUndoChange(
        open,
        { state: 'open', note: 'Bio; 500 g' },
        { state: 'open', note: 'Bio; 500 g' },
      ),
    ).toEqual(open);
  });

  it('lässt Einträge in Ruhe, die seit dem Import geändert wurden', () => {
    expect(importUndoChange(null, after, { state: 'done', note: '500 g' })).toBeNull();
    expect(importUndoChange(null, after, { state: 'open', note: '1 kg' })).toBeNull();
    expect(importUndoChange(null, after, null)).toBeNull();
  });
});

describe('chunkRows', () => {
  it('teilt in Zeilen zu je drei, die letzte darf kürzer sein', () => {
    expect(chunkRows([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
  });

  it('macht bei Größe 1 eine Zeile je Eintrag', () => {
    expect(chunkRows(['a', 'b'], 1)).toEqual([['a'], ['b']]);
  });

  it('gibt bei leerer Liste keine Zeilen zurück', () => {
    expect(chunkRows([], 3)).toEqual([]);
  });
});
