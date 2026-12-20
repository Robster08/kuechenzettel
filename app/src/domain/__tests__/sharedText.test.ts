import { describe, expect, it } from '@jest/globals';

import { sharedContent, withSource } from '../sharedText';

describe('sharedContent', () => {
  it('gibt null zurück, wenn nichts geteilt wurde', () => {
    expect(sharedContent({ text: '  ' })).toBeNull();
    expect(sharedContent({})).toBeNull();
  });

  it('übernimmt Text samt erstem Link', () => {
    const result = sharedContent({
      text: 'Nudelauflauf\n200 g Nudeln\nhttps://example.com/rezept mehr dazu',
    });
    expect(result).toEqual({
      text: 'Nudelauflauf\n200 g Nudeln\nhttps://example.com/rezept mehr dazu',
      url: 'https://example.com/rezept',
      linkOnly: false,
      image: null,
    });
  });

  it('erkennt einen reinen Link (Instagram)', () => {
    expect(sharedContent({ text: 'https://www.instagram.com/p/abc123/' })).toEqual({
      text: 'https://www.instagram.com/p/abc123/',
      url: 'https://www.instagram.com/p/abc123/',
      linkOnly: true,
      image: null,
    });
  });

  it('bevorzugt den erkannten Link des Moduls', () => {
    expect(
      sharedContent({ text: 'Schau mal: https://a.test/x', webUrl: 'https://a.test/x' })?.url,
    ).toBe('https://a.test/x');
  });

  it('stellt den Betreff voran, wenn er im Text fehlt', () => {
    expect(sharedContent({ text: '200 g Mehl', title: 'Pfannkuchen' })?.text).toBe(
      'Pfannkuchen\n200 g Mehl',
    );
    expect(sharedContent({ text: 'Pfannkuchen mit 200 g Mehl', title: 'pfannkuchen' })?.text).toBe(
      'Pfannkuchen mit 200 g Mehl',
    );
  });

  it('wertet Betreff plus Link nicht als reinen Link', () => {
    expect(sharedContent({ text: 'https://a.test/x', title: 'Linsencurry' })?.linkOnly).toBe(false);
  });
});

describe('sharedContent mit Bild', () => {
  it('übernimmt das erste lesbare Bild', () => {
    const result = sharedContent({
      files: [
        { path: 'file:///cache/a.gif', mimeType: 'image/gif' },
        { path: 'file:///cache/b.png', mimeType: 'image/PNG' },
      ],
    });
    expect(result).toEqual({
      text: '',
      url: null,
      linkOnly: false,
      image: { uri: 'file:///cache/b.png', mimeType: 'image/png' },
    });
  });

  it('ein Bild mit Link ist kein reiner Link', () => {
    const result = sharedContent({
      text: 'https://a.test/x',
      files: [{ path: 'file:///cache/b.jpg', mimeType: 'image/jpeg' }],
    });
    expect(result?.linkOnly).toBe(false);
    expect(result?.url).toBe('https://a.test/x');
  });

  it('ignoriert andere Dateien', () => {
    expect(
      sharedContent({ files: [{ path: 'file:///x.pdf', mimeType: 'application/pdf' }] }),
    ).toBeNull();
  });
});

describe('withSource', () => {
  it('hängt die Quelle an', () => {
    expect(withSource('', 'https://a.test')).toBe('Quelle: https://a.test');
    expect(withSource('Schmeckt auch kalt.\n', 'https://a.test')).toBe(
      'Schmeckt auch kalt.\nQuelle: https://a.test',
    );
  });

  it('lässt die Notizen ohne Link oder mit vorhandenem Link unverändert', () => {
    expect(withSource('Notiz', null)).toBe('Notiz');
    expect(withSource('Quelle: https://a.test', 'https://a.test')).toBe('Quelle: https://a.test');
  });
});
