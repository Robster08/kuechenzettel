import { describe, expect, it } from '@jest/globals';

import {
  categoriesOf,
  decodeEntities,
  isGermanPage,
  isoMinutes,
  MAX_PAGE_TEXT,
  pageText,
  recipeAsText,
  recipeFromHtml,
} from '../recipeLink';
import { onlyLink } from '../sharedText';

function page(jsonLd: unknown, extra = ''): string {
  return `<html><head><title>Testseite</title>
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>${extra}</head>
<body><p>Text</p></body></html>`;
}

describe('recipeFromHtml', () => {
  it('liest ein Rezept im Stil von Chefkoch (Abschnitte, Portionen als Liste)', () => {
    const html = page({
      '@context': 'https://schema.org',
      '@type': 'Recipe',
      name: 'Apfelkuchen &amp; Streusel',
      recipeYield: ['1', '12 Stücke'],
      totalTime: 'PT1H15M',
      recipeCategory: 'Backen',
      recipeIngredient: ['300 g Mehl', '1 Ei(er)', 'Salz und Pfeffer', 'evtl. Walnüsse'],
      recipeInstructions: [
        {
          '@type': 'HowToSection',
          name: 'Zubereitung',
          itemListElement: [
            {
              '@type': 'HowToStep',
              text: 'Hinweis:\nGroßes Blech.\nTeig kneten.\n\nÄpfel schälen.',
            },
            { '@type': 'HowToStep', text: 'Backen.' },
          ],
        },
      ],
    });
    const recipe = recipeFromHtml(html);
    expect(recipe).toMatchObject({
      title: 'Apfelkuchen & Streusel',
      servings: '1',
      duration: '75',
      steps: ['Hinweis: Großes Blech. Teig kneten.', 'Äpfel schälen.', 'Backen.'],
      notes: '',
      categories: ['baking'],
    });
    expect(recipe?.ingredients.map((i) => i.name)).toEqual([
      'Mehl',
      'Ei',
      'Salz',
      'Pfeffer',
      'Walnüsse',
    ]);
    expect(recipe?.ingredients[4].optional).toBe(true);
    expect(recipe?.ingredients[0].quantity).toBe('300 g');
    // „1 Ei(er)“: Pluralendung in Klammern fällt weg.
    expect(recipe?.ingredients[1]).toEqual({ name: 'Ei', quantity: '1', optional: false });
  });

  it('findet das Rezept in @graph und mit mehreren Typen', () => {
    const html = page({
      '@graph': [
        { '@type': 'WebPage', name: 'Blog' },
        {
          '@type': ['Recipe', 'NewsArticle'],
          name: 'Linsensuppe',
          recipeYield: 4,
          prepTime: 'PT15M',
          cookTime: 'PT30M',
          recipeIngredient: ['200 g rote Linsen'],
          recipeInstructions: 'Alles kochen.<br>Pürieren.',
        },
      ],
    });
    expect(recipeFromHtml(html)).toMatchObject({
      title: 'Linsensuppe',
      servings: '4',
      duration: '45',
      steps: ['Alles kochen.', 'Pürieren.'],
    });
  });

  it('nimmt Schritte als Liste von Texten', () => {
    const html = page({
      '@type': 'Recipe',
      name: 'Carbonara',
      recipeYield: '4',
      recipeIngredient: ['400 g  Spaghetti '],
      recipeInstructions: ['Nudeln kochen. \r\n', 'Speck anbraten.'],
    });
    expect(recipeFromHtml(html)?.steps).toEqual(['Nudeln kochen.', 'Speck anbraten.']);
  });

  it('hängt eine Einleitung mit Doppelpunkt an den nächsten Schritt', () => {
    const html = page({
      '@type': 'Recipe',
      name: 'Kuchen',
      recipeInstructions: 'Hinweis der Redaktion:\nKleines Blech.\nTeig kneten.',
    });
    expect(recipeFromHtml(html)?.steps).toEqual([
      'Hinweis der Redaktion: Kleines Blech.',
      'Teig kneten.',
    ]);
  });

  it('übergeht kaputte Blöcke und Blöcke ohne Rezept', () => {
    const html =
      '<script type="application/ld+json">{kaputt</script>' +
      page({ '@type': 'Organization', name: 'Verlag' }) +
      page({ '@type': 'Recipe', name: 'Brot', recipeIngredient: ['500 g Mehl'] });
    expect(recipeFromHtml(html)?.title).toBe('Brot');
  });

  it('verträgt rohe Zeilenumbrüche in Zeichenketten', () => {
    const html =
      '<script type="application/ld+json">{"@type":"Recipe","name":"Tee","recipeInstructions":"Wasser\nkochen"}</script>';
    expect(recipeFromHtml(html)?.steps).toEqual(['Wasser kochen']);
  });

  it('gibt null zurück ohne Rezeptdaten oder ohne Zutaten und Schritte', () => {
    expect(recipeFromHtml('<html><body>Kein Rezept</body></html>')).toBeNull();
    expect(recipeFromHtml(page({ '@type': 'Recipe', name: 'Leer' }))).toBeNull();
  });
});

describe('isoMinutes', () => {
  it.each([
    ['PT1H15M', 75],
    ['PT45M', 45],
    ['P0DT2H', 120],
    ['PT0.5H', 30],
    ['PT90S', 2],
    ['', 0],
    ['30 Minuten', 0],
    [undefined, 0],
  ])('%s → %i', (value, minutes) => {
    expect(isoMinutes(value)).toBe(minutes);
  });
});

describe('categoriesOf', () => {
  it('ordnet bekannte Namen zu und übergeht Unbekanntes', () => {
    expect(categoriesOf(['Hauptgericht', 'Nudeln', 'Vegetarisch'])).toEqual(['main', 'pasta']);
    expect(categoriesOf('Dessert, Kuchen')).toEqual(['dessert', 'baking']);
    expect(categoriesOf(undefined)).toEqual([]);
  });
});

describe('decodeEntities', () => {
  it('wandelt benannte und numerische Entities um', () => {
    expect(decodeEntities('S&uuml;&szlig; &#8211; &#x2013; &amp;nbsp; &foo;')).toBe(
      'Süß – – &nbsp; &foo;',
    );
  });
});

describe('pageText', () => {
  it('nimmt Titel, Beschreibung und Text ohne Skripte und Navigation', () => {
    const html = `<html><head><title>Fallback</title>
<meta property="og:title" content="Gnocchi-Pfanne">
<meta name="description" content="Schnell &amp; einfach">
<script>var x = 1;</script></head>
<body><nav>Menü</nav><h1>Gnocchi</h1><p>500 g Gnocchi<br>1 Zucchini</p>
<style>.a{}</style><footer>Impressum</footer></body></html>`;
    expect(pageText(html)).toBe(
      'Gnocchi-Pfanne\n\nSchnell & einfach\n\nGnocchi\n500 g Gnocchi\n1 Zucchini',
    );
  });

  it('kürzt lange Seiten', () => {
    expect(pageText(`<body>${'x '.repeat(20_000)}</body>`).length).toBe(MAX_PAGE_TEXT);
  });
});

describe('onlyLink', () => {
  it('erkennt einen einzelnen Link', () => {
    expect(onlyLink('  https://www.chefkoch.de/rezepte/1/x.html ')).toBe(
      'https://www.chefkoch.de/rezepte/1/x.html',
    );
  });

  it('gibt null zurück bei Text mit Link oder mehreren Links', () => {
    expect(onlyLink('Lecker! https://a.test/x')).toBeNull();
    expect(onlyLink('https://a.test/x https://b.test/y')).toBeNull();
    expect(onlyLink('200 g Mehl')).toBeNull();
  });
});

describe('isGermanPage', () => {
  it('erkennt die Sprache aus dem html-Element', () => {
    expect(isGermanPage('<html lang="de-DE">')).toBe(true);
    expect(isGermanPage('<html>')).toBe(true);
    expect(isGermanPage('<html class="x" lang="en-GB">')).toBe(false);
  });
});

describe('recipeAsText', () => {
  it('schreibt das Rezept als Text für die KI', () => {
    expect(
      recipeAsText({
        title: 'Carbonara',
        servings: '4',
        duration: '',
        ingredients: [
          { name: 'Spaghetti', quantity: '12 oz', optional: false },
          { name: 'Parsley', quantity: '', optional: true },
        ],
        steps: ['Boil pasta.', 'Mix.'],
        notes: '',
      }),
    ).toBe(
      'Carbonara\n\nServings: 4\n\nIngredients:\n12 oz Spaghetti\nParsley (optional)\n\nInstructions:\n1. Boil pasta.\n2. Mix.',
    );
  });
});
