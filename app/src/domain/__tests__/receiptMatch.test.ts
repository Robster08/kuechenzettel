import { describe, expect, it } from '@jest/globals';

import {
  joinReceiptNames,
  matchReceipt,
  notOnReceipt,
  parseAiReceipt,
  purchaseForReceipt,
  purchasesFromEntries,
  purchaseWindow,
  type BoughtItem,
  type ReceiptEntry,
} from '../receiptMatch';

const catalog = [
  { id: 'milch', name: 'Milch', nameNormalized: 'milch' },
  { id: 'zitrone', name: 'Zitrone', nameNormalized: 'zitrone' },
  { id: 'raclette', name: 'Raclette-Käse', nameNormalized: 'raclette-kaese' },
];
const line = (receiptName: string, quantity = '1 Stück') => ({ receiptName, quantity });
const entry = (over: Partial<ReceiptEntry>): ReceiptEntry => ({
  receiptName: 'X',
  quantity: '1 Stück',
  itemId: null,
  name: 'X',
  selected: true,
  ...over,
});
const bought = (over: Partial<BoughtItem>): BoughtItem => ({
  purchaseId: 'p1',
  itemId: 'milch',
  itemName: 'Milch',
  receiptNames: null,
  ...over,
});

describe('parseAiReceipt', () => {
  it('ordnet über die Nummer zu und übergeht unbekannte Nummern', () => {
    const guesses = parseAiReceipt(
      {
        items: [
          { index: 2, name: ' Milch ', household: true },
          { index: 1, name: 'Geschenkpapier', household: false },
          { index: 9, name: 'Erfunden', household: true },
        ],
      },
      ['Geschenkpapier', 'KLC H-Milch'],
    );
    expect([...(guesses ?? [])]).toEqual([
      ['KLC H-Milch', { name: 'Milch', household: true }],
      ['Geschenkpapier', { name: 'Geschenkpapier', household: false }],
    ]);
  });

  it('lehnt eine falsche Form ab', () => {
    expect(parseAiReceipt({ items: [{ name: 'Milch' }] }, ['Milch'])).toBeNull();
    expect(parseAiReceipt(null, [])).toBeNull();
  });
});

describe('matchReceipt', () => {
  it('frühere Zuordnung schlägt die KI', () => {
    const [e] = matchReceipt(
      [line('Raclette Natur')],
      catalog,
      new Map([['Raclette Natur', 'raclette']]),
      new Map([['Raclette Natur', { name: 'Milch', household: true }]]),
    );
    expect(e).toMatchObject({ itemId: 'raclette', name: 'Raclette-Käse', selected: true });
  });

  it('Vorschläge ohne Ähnlichkeit zum Bon-Namen sind nicht vorausgewählt', () => {
    const guess = (name: string) => ({ name, household: true });
    const entries = matchReceipt(
      [line('Abk. Rot.Cuv.'), line('K.Magerquark'), line('Kräuter Schnittl. 20g'), line('KBio.Ei')],
      catalog,
      new Map(),
      new Map([
        ['Abk. Rot.Cuv.', guess('Milch')],
        ['K.Magerquark', guess('Quark')],
        ['Kräuter Schnittl. 20g', guess('Schnittlauch')],
        ['KBio.Ei', guess('Ei')],
      ]),
    );
    expect(entries.map((e) => [e.name, e.selected, e.doubtful])).toEqual([
      ['Milch', false, true],
      ['Quark', true, false],
      ['Schnittlauch', true, false],
      ['Ei', true, false],
    ]);
  });

  it('Beiwörter machen ein anderes Produkt, Einzahl/Mehrzahl nicht', () => {
    const entries = matchReceipt(
      [line('getr.Zitrone'), line('Zitronen')],
      catalog,
      new Map(),
      new Map([
        ['getr.Zitrone', { name: 'getrocknete Zitrone', household: true }],
        ['Zitronen', { name: 'Zitronen', household: true }],
      ]),
    );
    expect(entries.map((e) => [e.itemId, e.name])).toEqual([
      [null, 'Getrocknete Zitrone'],
      ['zitrone', 'Zitrone'],
    ]);
  });

  it('eine Zuordnung zu einem gelöschten Artikel zählt nicht', () => {
    const [e] = matchReceipt([line('Foo')], catalog, new Map([['Foo', 'weg']]), new Map());
    expect(e).toMatchObject({ itemId: null, name: '', selected: false });
  });

  it('KI: Katalogartikel, neuer Artikel, nichts für den Haushalt, unklar', () => {
    const entries = matchReceipt(
      [line('KLC H-Milch'), line('LM Dinkelmehl'), line('Geschenkpapier'), line('Abc')],
      catalog,
      new Map(),
      new Map([
        ['KLC H-Milch', { name: 'Milch', household: true }],
        ['LM Dinkelmehl', { name: 'Dinkelmehl', household: true }],
        ['Geschenkpapier', { name: 'Geschenkpapier', household: false }],
        ['Abc', { name: '', household: true }],
      ]),
    );
    expect(entries.map((e) => [e.itemId, e.name, e.selected])).toEqual([
      ['milch', 'Milch', true],
      [null, 'Dinkelmehl', true],
      [null, 'Geschenkpapier', false],
      [null, '', false],
    ]);
  });

  it('ohne KI: Eigenmarke und Packungsgröße stören nicht', () => {
    const entries = matchReceipt(
      [line('Zitronen 400g KBio'), line('K.Milch'), line('KBio.Milch'), line('Kabeljau')],
      catalog,
      new Map(),
      new Map(),
    );
    expect(entries.map((e) => e.itemId)).toEqual(['zitrone', 'milch', 'milch', null]);
  });
});

describe('purchasesFromEntries', () => {
  it('fasst je Artikel zusammen und nimmt nur Ausgewähltes mit Namen', () => {
    expect(
      purchasesFromEntries([
        entry({ receiptName: 'A', itemId: 'raclette', name: 'Raclette-Käse', quantity: '2 Stück' }),
        entry({ receiptName: 'B', itemId: 'raclette', name: 'Raclette-Käse', quantity: '1 Stück' }),
        entry({ receiptName: 'C', name: 'Dinkelmehl' }),
        entry({ receiptName: 'D', name: 'dinkelmehl', quantity: '2 Stück' }),
        entry({ receiptName: 'E', selected: false }),
        entry({ receiptName: 'F', name: ' ' }),
      ]),
    ).toEqual([
      {
        itemId: 'raclette',
        name: 'Raclette-Käse',
        quantity: '3 Stück',
        receiptNames: ['A', 'B'],
      },
      { itemId: null, name: 'Dinkelmehl', quantity: '3 Stück', receiptNames: ['C', 'D'] },
    ]);
  });
});

describe('Abgleich mit Käufen', () => {
  it('meldet Abgehaktes, das auf keinem Bon steht', () => {
    const missing = notOnReceipt(
      [entry({ itemId: 'milch', selected: false })],
      [
        bought({}),
        bought({ purchaseId: 'p2', itemId: 'zitrone' }),
        bought({ purchaseId: 'p3', itemId: 'raclette', receiptNames: 'Anderer Bon' }),
      ],
    );
    expect(missing.map((m) => m.purchaseId)).toEqual(['p2']);
  });

  it('derselbe Bon noch einmal trifft denselben Kauf, ein anderer Bon legt neu an', () => {
    const list = [bought({ receiptNames: 'KLC H-Milch\nBio Milch' })];
    expect(purchaseForReceipt(list, ['Bio Milch'])).toBe('p1');
    expect(purchaseForReceipt(list, ['Andere Milch'])).toBeNull();
    expect(purchaseForReceipt([...list, bought({ purchaseId: 'p2' })], ['Neu'])).toBe('p2');
  });

  it('Zeitraum: Beginn des Einkaufstags bis 24 Stunden nach dem Bezahlen', () => {
    const { from, to } = purchaseWindow(new Date(2026, 0, 2, 10, 15).toISOString());
    expect(from).toBe(new Date(2026, 0, 2).toISOString());
    expect(to).toBe(new Date(2026, 0, 3, 10, 15).toISOString());
  });

  it('kürzt Bon-Namen nur an ganzen Namen', () => {
    const names = Array.from({ length: 50 }, (_, i) => `${i}`.padStart(60, 'x'));
    const text = joinReceiptNames(names);
    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text.split('\n').every((n) => n.length === 60)).toBe(true);
  });
});
