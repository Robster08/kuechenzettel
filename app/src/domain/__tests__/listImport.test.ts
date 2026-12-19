import { describe, expect, it } from '@jest/globals';

import { entriesFromParsed, parseAiList, parseListText } from '../listImport';

describe('parseListText', () => {
  it('liest eine Chat-Liste mit Überschriften, Emojis und Mengen', () => {
    const text = [
      'Einkauf Samstag 🛒',
      'Obst & Gemüse:',
      '- 2 Zwiebeln',
      '- Bananen',
      'Kühlregal:',
      '- Milch 2x',
      '- Joghurt laktosefrei',
      '✅ Brot',
      'Klopapier!!',
    ].join('\n');
    expect(parseListText(text)).toEqual([
      { name: 'Zwiebeln', quantity: '2' },
      { name: 'Bananen', quantity: '' },
      { name: 'Milch', quantity: '2' },
      { name: 'Joghurt laktosefrei', quantity: '' },
      { name: 'Brot', quantity: '' },
      { name: 'Klopapier', quantity: '' },
    ]);
  });

  it('überspringt Plauderei und lange Sätze', () => {
    const text = [
      'Hier ist deine Einkaufsliste für die Woche:',
      '**Gemüse**',
      '* 500 g Möhren',
      'Lass mich wissen, ob du noch eine vegetarische Variante möchtest!',
    ].join('\n');
    expect(parseListText(text)).toEqual([{ name: 'Möhren', quantity: '500 g' }]);
  });

  it('zerlegt auch lange Komma-Listen, aber keine Sätze mit Kommas', () => {
    const long =
      'Butter,Joghurt,Feta,Sahne,Reis,Nudeln,Zahnpasta,Tomaten,Zitronen,Feldsalat,Kaffee,Brot';
    expect(parseListText(long).map((i) => i.name)).toHaveLength(12);
    expect(
      parseListText('Wenn du magst, kannst du das morgen holen, dann ist es für Samstag da'),
    ).toEqual([]);
  });

  it('lässt die Einleitung einer geteilten Nachricht weg', () => {
    expect(
      parseListText('Bring bitte noch mit: Eier, Quark, Gurke, Paprika').map((i) => i.name),
    ).toEqual(['Eier', 'Quark', 'Gurke', 'Paprika']);
    expect(parseListText('Mehl: 200 g')).toEqual([{ name: 'Mehl', quantity: '200 g' }]);
  });

  it('zerlegt Komma-Listen, auch kleingeschrieben', () => {
    expect(parseListText('milch, eier, brot').map((i) => i.name)).toEqual([
      'Milch',
      'Eier',
      'Brot',
    ]);
    expect(parseListText('Salz und Pfeffer').map((i) => i.name)).toEqual(['Salz', 'Pfeffer']);
  });

  it('entfernt Abhak-Kästchen aus Notiz-Apps', () => {
    expect(parseListText('[ ] Butter\n[x] Mehl 1 kg\n☐ Eier').map((i) => i.name)).toEqual([
      'Butter',
      'Mehl',
      'Eier',
    ]);
  });

  it('fasst doppelte Artikel zusammen', () => {
    expect(parseListText('2 Zwiebeln\nKäse\n1 Zwiebeln')).toEqual([
      { name: 'Zwiebeln', quantity: '2 + 1' },
      { name: 'Käse', quantity: '' },
    ]);
  });

  it('begrenzt die Anzahl der Artikel', () => {
    // Namen ohne Ziffern („Sorte ab“), sonst wären es Mengen desselben Artikels.
    const letters = (i: number) =>
      String.fromCharCode(97 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26));
    const text = Array.from({ length: 250 }, (_, i) => `Sorte ${letters(i)}`).join('\n');
    expect(parseListText(text)).toHaveLength(200);
  });

  it('begrenzt die Länge zusammengefasster Mengen', () => {
    const text = Array.from({ length: 100 }, (_, i) => `Milch ${i + 1}`).join('\n');
    const [milk] = parseListText(text);
    expect(milk?.quantity.length).toBeLessThanOrEqual(120);
  });

  it('liest kopierte Tabellen (Tabulator): Name und Menge getrennt, Zusätze hinter die Menge', () => {
    const text = [
      'Feldsalat\t500 g (4–5 Beutel)',
      'Garnelen, roh, geschält\t500 g',
      'Rote Bete, Scheiben\t1 Glas',
      'Weißer Balsamico\t1 Flasche',
      'Birnen (Conference)\t5 Stück',
    ].join('\n');
    expect(parseListText(text)).toEqual([
      { name: 'Feldsalat', quantity: '500 g (4–5 Beutel)' },
      { name: 'Garnelen', quantity: '500 g, roh, geschält' },
      { name: 'Rote Bete', quantity: '1 Glas, Scheiben' },
      { name: 'Weißer Balsamico', quantity: '1 Flasche' },
      { name: 'Birnen', quantity: '5 Stück, Conference' },
    ]);
  });

  it('teilt „je“-Zeilen und Oberbegriffe mit Doppelpunkt in einzelne Artikel', () => {
    const text = [
      'Frische Kräuter: Petersilie, Rosmarin, Thymian\tje 1 Bund',
      'Zimt und Vanillezucker\tje 1 Packung',
    ].join('\n');
    expect(parseListText(text)).toEqual([
      { name: 'Petersilie', quantity: '1 Bund' },
      { name: 'Rosmarin', quantity: '1 Bund' },
      { name: 'Thymian', quantity: '1 Bund' },
      { name: 'Zimt', quantity: '1 Packung' },
      { name: 'Vanillezucker', quantity: '1 Packung' },
    ]);
  });

  it('liest Markdown-Tabellen ohne Kopf- und Trennzeile', () => {
    const text = '| Artikel | Menge |\n|---|---|\n| **Butter** | 250 g |\n| Dijon-Senf | 1 Glas |';
    expect(parseListText(text)).toEqual([
      { name: 'Butter', quantity: '250 g' },
      { name: 'Dijon-Senf', quantity: '1 Glas' },
    ]);
  });

  it('gibt bei leerem Text nichts zurück', () => {
    expect(parseListText('  \n\nEinkaufsliste:\n')).toEqual([]);
  });
});

describe('parseAiList', () => {
  it('übernimmt Namen und Mengen', () => {
    expect(
      parseAiList({
        items: [
          { name: ' Milch ', quantity: '2 l' },
          { name: 'Eier', quantity: '' },
        ],
      }),
    ).toEqual([
      { name: 'Milch', quantity: '2 l' },
      { name: 'Eier', quantity: '' },
    ]);
  });

  it('lässt leere und überlange Namen weg', () => {
    expect(
      parseAiList({
        items: [
          { name: '', quantity: '1' },
          { name: 'x'.repeat(81), quantity: '' },
        ],
      }),
    ).toEqual([]);
  });

  it('lehnt eine falsche Form ab', () => {
    expect(parseAiList(null)).toBeNull();
    expect(parseAiList({ recipe: {} })).toBeNull();
    expect(parseAiList({ items: [{ quantity: '1' }] })).toBeNull();
    expect(parseAiList({ items: ['Milch'] })).toBeNull();
  });

  it('begrenzt die Anzahl der Artikel', () => {
    const items = Array.from({ length: 250 }, (_, i) => ({ name: `Artikel ${i}`, quantity: '' }));
    expect(parseAiList({ items })).toHaveLength(200);
  });
});

describe('entriesFromParsed', () => {
  const catalog = [
    { id: 'zwiebel', name: 'Zwiebel', nameNormalized: 'zwiebel' },
    { id: 'knoblauch', name: 'Knoblauch', nameNormalized: 'knoblauch' },
  ];

  it('ordnet dem Katalog zu und kennzeichnet neue Artikel', () => {
    const entries = entriesFromParsed(
      [
        { name: 'Zwiebeln', quantity: '2' },
        { name: 'Knoblauchzehen', quantity: '3' },
        { name: 'kokosmilch', quantity: '1 Dose' },
      ],
      catalog,
    );
    expect(entries.map(({ itemId, name, quantity }) => ({ itemId, name, quantity }))).toEqual([
      { itemId: 'zwiebel', name: 'Zwiebel', quantity: '2' },
      { itemId: 'knoblauch', name: 'Knoblauch', quantity: '3 Zehen' },
      { itemId: null, name: 'Kokosmilch', quantity: '1 Dose' },
    ]);
  });

  it('fasst Einträge zusammen, die beim selben Artikel landen', () => {
    const entries = entriesFromParsed(
      [
        { name: 'Zwiebel', quantity: '1' },
        { name: 'Zwiebeln', quantity: '2' },
      ],
      catalog,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]?.quantity).toBe('1 + 2');
  });
});
