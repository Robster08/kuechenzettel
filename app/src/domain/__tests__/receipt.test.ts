import { describe, expect, it } from '@jest/globals';
import { strToU8, zlibSync } from 'fflate';

import { pdfTextLines } from '../pdfText';
import { addQuantities, formatCents, parseReceipt } from '../receipt';

/** Erfundener Bon in der Form der Kaufland-App. */
const RECEIPT = [
  'Musterstraße 1',
  'Preis EUR',
  'K.Schlagsahne 4 * 0,59 2,36 B',
  'Laugenstange',
  '2 * 0,65 1,30 B',
  'Limonade 1,29 A',
  'K Card XTRA Rabatt -0,30',
  'Pfandartikel 0,25 A',
  'Schafskäse 0,175 kg 1,73 B',
  'Schafskäse 0,170 kg 1,68 B',
  'Bierschinken',
  '0,265 kg 2,95 B',
  'Sie sparen 30% oder 1,26 EUR!',
  'Rucola 125g St',
  '5 * 0,99 4,95 B',
  'Kidneybohn.3x255ml 1,99 B',
  'Süsskartoffel 1,200 kg 4,80 A',
  'Zwischensumme 23,00',
  '--------------Rabattaktion--------------',
  'K Card XTRA Rabatt -7,00',
  'Summe 16,00',
  'Kartenzahlung 16,00',
  'Datum:02.01.26 Zeit: 10:15:38 Bon:1',
];

/** Kleines PDF, aufgebaut wie die von Skia: jedes Zeichen einzeln platziert, Text gepackt. */
function pdfOf(lines: string[], options: { crlf?: boolean } = {}): Uint8Array {
  const chars = [...new Set(lines.join(''))];
  const hex = (n: number, length: number) => n.toString(16).padStart(length, '0').toUpperCase();
  const cmap =
    '1 begincodespacerange\n<00> <FF>\nendcodespacerange\n' +
    `${chars.length} beginbfchar\n` +
    chars.map((c, i) => `<${hex(i + 1, 2)}> <${hex(c.charCodeAt(0), 4)}>`).join('\n') +
    '\nendbfchar';
  const content = [
    '1 0 0 -1 0 2000 cm\nq\n',
    ...lines.map(
      (line, row) =>
        `BT\n/F6 36 Tf\n1 0 0 -1 0 0 Tm\n56 ${-100 - row * 48} Td ` +
        [...line].map((c) => `<${hex(chars.indexOf(c) + 1, 2)}> Tj\n22 0 Td `).join('') +
        '\nET\n',
    ),
    'Q\n',
  ].join('');
  const nl = options.crlf ? '\r\n' : '\n';
  const parts: Uint8Array[] = [];
  const text = (s: string) => parts.push(strToU8(s, true));
  const stream = (id: number, data: string) => {
    const packed = zlibSync(strToU8(data, true));
    text(`${id} 0 obj\n<</Filter /FlateDecode /Length ${packed.length}>> stream${nl}`);
    parts.push(packed);
    text(`\nendstream\nendobj\n`);
  };
  text('%PDF-1.4\n');
  text(
    '2 0 obj\n<</Type /Page /Resources <</Font <</F6 6 0 R>>>> /Contents 12 0 R /Parent 13 0 R>>\nendobj\n',
  );
  text('6 0 obj\n<</Type /Font /Subtype /Type3 /ToUnicode 9 0 R>>\nendobj\n');
  stream(9, cmap);
  stream(12, content);
  text('13 0 obj\n<</Type /Pages /Count 1 /Kids [2 0 R]>>\nendobj\n');
  text('14 0 obj\n<</Type /Catalog /Pages 13 0 R>>\nendobj\n');
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.length;
  }
  return bytes;
}

describe('pdfTextLines', () => {
  it('liest Zeilen mit Umlauten von oben nach unten', () => {
    expect(pdfTextLines(pdfOf(RECEIPT))).toEqual(RECEIPT);
    expect(pdfTextLines(pdfOf(['Käse  1,99 B', 'Öl'], { crlf: true }))).toEqual([
      'Käse 1,99 B',
      'Öl',
    ]);
  });

  it('lehnt anderes ab', () => {
    expect(() => pdfTextLines(strToU8('Hallo'))).toThrow('Kein PDF');
    expect(() => pdfTextLines(strToU8('%PDF-1.4\n/Encrypt 5 0 R'))).toThrow('verschlüsselt');
    expect(pdfTextLines(strToU8('%PDF-1.4\n'))).toEqual([]);
  });

  it('bricht bei übermäßig aufgeblähtem Inhalt ab', () => {
    const packed = zlibSync(new Uint8Array(20_000_000));
    const head = strToU8(
      '%PDF-1.4\n1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n' +
        '2 0 obj\n<</Type /Pages /Kids [3 0 R]>>\nendobj\n' +
        '3 0 obj\n<</Type /Page /Contents 4 0 R>>\nendobj\n4 0 obj\n<</Filter /FlateDecode>> stream\n',
    );
    const tail = strToU8('\nendstream\nendobj\n');
    const bytes = new Uint8Array([...head, ...packed, ...tail]);
    expect(() => pdfTextLines(bytes)).toThrow('zu groß');
  });
});

describe('pdfTextLines mit präparierten Dateien', () => {
  const pdf = (contents: string, cmap: string, content: string) =>
    strToU8(
      '%PDF-1.4\n1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n' +
        '2 0 obj\n<</Type /Pages /Kids [3 0 R]>>\nendobj\n' +
        `3 0 obj\n<</Type /Page /Resources <</Font <</F1 5 0 R>>>> /Contents ${contents}>>\nendobj\n` +
        `4 0 obj\n<<>> stream\n${content}\nendstream\nendobj\n` +
        '5 0 obj\n<</Type /Font /ToUnicode 6 0 R>>\nendobj\n' +
        `6 0 obj\n<<>> stream\n${cmap}\nendstream\nendobj\n`,
      true,
    );
  const show = 'BT /F1 10 Tf (A) Tj ET';

  it('riesige Zeichencodes führen nicht in eine Endlosschleife', () => {
    const range = (from: string) => `beginbfrange <${from}> <${from}> <0042> endbfrange`;
    expect(pdfTextLines(pdf('4 0 R', range('41'), show))).toEqual(['B']);
    expect(pdfTextLines(pdf('4 0 R', range('FFFFFFFFFFFFFFFF'), show))).toEqual([]);
  });

  it('oft verwiesene Datenströme und riesige Tabellen zählen zusammen', () => {
    const many = `[${'4 0 R '.repeat(1000)}]`;
    expect(() => pdfTextLines(pdf(many, '', ' '.repeat(10_000)))).toThrow('zu groß');
    const ranges = '<00000> <0FFFF> <0041> <10000> <1FFFF> <0041>';
    expect(() => pdfTextLines(pdf('4 0 R', `beginbfrange ${ranges} endbfrange`, show))).toThrow(
      'zu groß',
    );
  });

  it('zu viele Objekte werden abgelehnt', () => {
    const objects = Array.from({ length: 2100 }, (_, i) => `${i} 0 obj\nendobj\n`).join('');
    expect(() => pdfTextLines(strToU8(`%PDF-1.4\n${objects}`))).toThrow('zu groß');
  });
});

describe('parseReceipt', () => {
  it('liest Positionen, Mengen und Kaufzeitpunkt; ohne Rabatt und Pfand', () => {
    const receipt = parseReceipt(RECEIPT);
    expect(receipt?.lines).toEqual([
      { receiptName: 'K.Schlagsahne', quantity: '4 Stück', priceCents: 236 },
      { receiptName: 'Laugenstange', quantity: '2 Stück', priceCents: 130 },
      { receiptName: 'Limonade', quantity: '1 Stück', priceCents: 99 },
      { receiptName: 'Schafskäse', quantity: '345 g', priceCents: 341 },
      { receiptName: 'Bierschinken', quantity: '265 g', priceCents: 295 },
      { receiptName: 'Rucola 125g St', quantity: '5 × 125 g', priceCents: 495 },
      { receiptName: 'Kidneybohn.3x255ml', quantity: '3 × 255 ml', priceCents: 199 },
      { receiptName: 'Süsskartoffel', quantity: '1,2 kg', priceCents: 480 },
    ]);
    expect(receipt?.complete).toBe(true);
    // Endsumme nach der Rabattaktion, nicht die Zwischensumme.
    expect(receipt?.totalCents).toBe(1600);
    expect(receipt?.purchasedAt).toBe(new Date(2026, 0, 2, 10, 15).toISOString());
  });

  it('zieht Rabatt vom Produkt darüber ab, Leergut von keinem', () => {
    const receipt = parseReceipt([
      'Preis EUR',
      'Leergut -3,00',
      'Limonade 1,29 A',
      'Pfandartikel 0,25 A',
      'K Card XTRA Rabatt -0,30',
      'Leergut -0,50',
      'Kaugummi 0,50 B',
      'Coupon -2,00',
      'Quark 9,99 B',
      'Summe 6,23',
      'Datum:02.01.26 Zeit: 10:15:38 Bon:1',
    ]);
    expect(receipt?.lines.map((l) => l.priceCents)).toEqual([99, 50, 999]);
    expect(receipt).toMatchObject({ totalCents: 623, complete: true });
  });

  it('merkt, wenn die Summe nicht passt', () => {
    expect(parseReceipt(RECEIPT.filter((l) => !l.startsWith('Limonade')))?.complete).toBe(false);
  });

  it('gibt null zurück, wenn es kein Bon ist', () => {
    expect(parseReceipt(['Rechnung', 'Summe 10,00'])).toBeNull();
    expect(parseReceipt([])).toBeNull();
    expect(parseReceipt(RECEIPT.slice(0, -1))).toBeNull();
  });
});

describe('addQuantities', () => {
  it.each([
    ['2 Stück', '1 Stück', '3 Stück'],
    ['1,5 kg', '0,25 kg', '1,75 kg'],
    ['2 × 150 g', '1 Stück', '2 × 150 g + 1 Stück'],
    ['', '1 Stück', '1 Stück'],
  ])('%s + %s = %s', (a, b, sum) => {
    expect(addQuantities(a, b)).toBe(sum);
  });
});

describe('formatCents', () => {
  it.each([
    [0, '0,00 €'],
    [5, '0,05 €'],
    [1600, '16,00 €'],
    [123456, '1.234,56 €'],
  ])('%i → %s', (value, text) => {
    expect(formatCents(value)).toBe(text);
  });
});
