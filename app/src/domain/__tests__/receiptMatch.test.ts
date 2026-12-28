import { describe, expect, it } from '@jest/globals';

import {
  joinReceiptNames,
  matchReceipt,
  notOnReceipt,
  parseAiReceipt,
  purchaseForReceipt,
  purchasesFromEntries,
  purchaseWindow,
  putBackEffect,
  receiptFinishesEntry,
  receiptStocksPantry,
  unknownNames,
  type BoughtItem,
  type ReceiptEntry,
} from '../receiptMatch';

const catalog = [
  { id: 'milch', name: 'Milch', nameNormalized: 'milch' },
  { id: 'zitrone', name: 'Zitrone', nameNormalized: 'zitrone' },
  { id: 'raclette', name: 'Raclette-Käse', nameNormalized: 'raclette-kaese' },
];
const line = (receiptName: string, quantity = '1 Stück') => ({
  receiptName,
  quantity,
  priceCents: 100,
});
const entry = (over: Partial<ReceiptEntry>): ReceiptEntry => ({
  receiptName: 'X',
  quantity: '1 Stück',
  priceCents: 100,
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
  receiptId: null,
  ...over,
});

describe('matchReceipt', () => {
  const match = (names: string[], known = new Map<string, string>()) =>
    matchReceipt(
      names.map((n) => line(n)),
      catalog,
      known,
    ).map((e) => [e.itemId, e.name, e.selected]);

  it('frühere Zuordnung schlägt den Namen; ein gelöschter Artikel zählt nicht', () => {
    expect(match(['Milch'], new Map([['Milch', 'raclette']]))).toEqual([
      ['raclette', 'Raclette-Käse', true],
    ]);
    expect(match(['Foo'], new Map([['Foo', 'weg']]))).toEqual([[null, 'Foo', false]]);
  });

  it('gleicher Name: Eigenmarke, Packungsgröße und Mehrzahl stören nicht', () => {
    expect(match(['Zitronen 400g KBio', 'K.Milch', 'KBio.Milch'])).toEqual([
      ['zitrone', 'Zitrone', true],
      ['milch', 'Milch', true],
      ['milch', 'Milch', true],
    ]);
  });

  it('steckt ein Artikel im Namen, ist er nur ein Vorschlag', () => {
    expect(match(['KLC H-Milch', 'getr.Zitronen', 'getrocknete Zitrone'])).toEqual([
      ['milch', 'Milch', false],
      ['zitrone', 'Zitrone', false],
      ['zitrone', 'Zitrone', false],
    ]);
  });

  it('Teile zusammengesetzter Wörter zählen nicht', () => {
    expect(match(['K.Buttermilch 500g', 'Milchreis'])).toEqual([
      [null, 'Buttermilch', false],
      [null, 'Milchreis', false],
    ]);
  });

  it('der längste enthaltene Artikel gewinnt', () => {
    const more = [...catalog, { id: 'kokos', name: 'Kokosmilch', nameNormalized: 'kokosmilch' }];
    expect(matchReceipt([line('Bio Kokosmilch Do.')], more, new Map())[0].itemId).toBe('kokos');
  });

  it('Unbekanntes wird als neuer Artikel ohne Marke und Größe vorgeschlagen', () => {
    expect(match(['K.Schlagsahne', 'Rosinenbrötchen', 'Rosmarin 20g', '500g'])).toEqual([
      [null, 'Schlagsahne', false],
      [null, 'Rosinenbrötchen', false],
      [null, 'Rosmarin', false],
      [null, '500g', false],
    ]);
  });
});

describe('parseAiReceipt', () => {
  it('ordnet über die Nummer zu; Unbekanntes und Leeres fällt weg', () => {
    const items = [
      { i: 2, n: ' Milch ' },
      { i: 1, n: 'Geschenkpapier', once: true },
      { i: 3, n: '' },
      { i: 9, n: 'Erfunden' },
    ];
    expect([...(parseAiReceipt({ items }, ['Papier', 'KLC H-Milch', 'Abc']) ?? [])]).toEqual([
      ['KLC H-Milch', { name: 'Milch', once: false }],
      ['Papier', { name: 'Geschenkpapier', once: true }],
    ]);
  });

  it('lehnt eine falsche Form ab', () => {
    expect(parseAiReceipt({ items: [{ n: 'Milch' }] }, ['Milch'])).toBeNull();
    expect(parseAiReceipt(null, [])).toBeNull();
  });
});

describe('Zuordnung mit KI', () => {
  it('gefragt wird nur nach Unklarem', () => {
    const lines = ['K.Milch', 'Raclette Natur', 'KLC H-Milch', 'Abc'].map((n) => line(n));
    expect(unknownNames(lines, catalog, new Map([['Raclette Natur', 'raclette']]))).toEqual([
      'KLC H-Milch',
      'Abc',
    ]);
  });

  it('ähnliche Vorschläge sind vorausgewählt, geratene und einmalige nicht', () => {
    const guess = (name: string, once = false) => ({ name, once });
    const entries = matchReceipt(
      ['KLC H-Milch', 'LM Dinkelm.', 'Abk. Rot.Cuv.', 'Tragetasche', 'getr.Zitr.'].map((n) =>
        line(n),
      ),
      catalog,
      new Map(),
      new Map([
        ['KLC H-Milch', guess('Milch')],
        ['LM Dinkelm.', guess('Dinkelmehl')],
        ['Abk. Rot.Cuv.', guess('Milch')],
        ['Tragetasche', guess('Tragetasche', true)],
        ['getr.Zitr.', guess('getrocknete Zitrone')],
      ]),
    );
    expect(entries.map((e) => [e.itemId, e.name, e.selected, e.doubtful])).toEqual([
      ['milch', 'Milch', true, false],
      [null, 'Dinkelmehl', true, false],
      ['milch', 'Milch', false, true],
      [null, 'Tragetasche', false, false],
      [null, 'Getrocknete Zitrone', true, false],
    ]);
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
        priceCents: 200,
      },
      {
        itemId: null,
        name: 'Dinkelmehl',
        quantity: '3 Stück',
        receiptNames: ['C', 'D'],
        priceCents: 200,
      },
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
    expect(purchaseForReceipt(list, ['Bio Milch'], 'bon')).toBe('p1');
    expect(purchaseForReceipt(list, ['Andere Milch'], 'bon')).toBeNull();
    expect(purchaseForReceipt([...list, bought({ purchaseId: 'p2' })], ['Neu'], 'bon')).toBe('p2');
  });

  it('trennt zwei Bons mit demselben Produkt', () => {
    const list = [bought({ receiptNames: 'Bio Milch', receiptId: 'morgens' })];
    expect(purchaseForReceipt(list, ['Bio Milch'], 'morgens')).toBe('p1');
    expect(purchaseForReceipt(list, ['Bio Milch'], 'abends')).toBeNull();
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

describe('Wirkung auf Liste und Vorrat', () => {
  const paid = '2026-12-10T09:00:00.000Z';
  const before = '2026-12-10T08:00:00.000Z';
  /** So kommt die Zeit vom Server: Mikrosekunden und Zeitzone. */
  const after = '2026-12-10T09:00:00.500123+00:00';

  it('erledigt nur Offenes, das seit dem Kauf nicht geändert wurde', () => {
    expect(receiptFinishesEntry({ state: 'open', updatedAt: before }, paid)).toBe(true);
    expect(receiptFinishesEntry({ state: 'open', updatedAt: after }, paid)).toBe(false);
    expect(receiptFinishesEntry({ state: 'removed', updatedAt: before }, paid)).toBe(false);
    expect(receiptFinishesEntry(undefined, paid)).toBe(false);
  });

  it('füllt den Vorrat auf, außer er wurde seit dem Kauf geändert', () => {
    expect(receiptStocksPantry(undefined, paid)).toBe(true);
    expect(receiptStocksPantry({ updatedAt: before }, paid)).toBe(true);
    expect(receiptStocksPantry({ updatedAt: after }, paid)).toBe(false);
  });

  it('nimmt beim nicht Gekauften nur zurück, was das Abhaken bewirkt hat', () => {
    expect(putBackEffect('done', 'available')).toEqual({ reopen: true, emptyPantry: true });
    expect(putBackEffect('open', 'low')).toEqual({ reopen: false, emptyPantry: false });
    expect(putBackEffect(undefined, undefined)).toEqual({ reopen: false, emptyPantry: false });
  });
});
