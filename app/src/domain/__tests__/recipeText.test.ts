import { describe, expect, it } from '@jest/globals';

import { normalizeItemName } from '../names';
import {
  draftFromParsed,
  parseIngredientLine,
  parseRecipeText,
  resolveIngredient,
} from '../recipeText';

const CHATGPT = `Gerne! Hier ist ein einfaches Rezept für Ofengemüse mit Feta:

### Ofengemüse mit Feta

**Portionen:** 2
**Zubereitungszeit:** 10 Minuten
**Backzeit:** 30 Minuten

#### Zutaten
- 2 Paprika (rot und gelb)
- 1 Zucchini
- 200 g Feta
- 3 EL Olivenöl
- Salz und Pfeffer
- 1 TL getrockneter Oregano

#### Zubereitung
1. Den Ofen auf 200 °C vorheizen.
2. **Gemüse schneiden:** Paprika und Zucchini würfeln.
   - Mit Öl und Gewürzen mischen.
3. Feta darüberbröseln und 30 Minuten backen.

**Tipp:** Dazu passt frisches Baguette.

Guten Appetit!`;

const INSTAGRAM = `Cremige Gnocchi-Pfanne 🍅🧀 Schnell gemacht & sooo lecker!

Zutaten für 2 Portionen:
🔸 500 g Gnocchi
🔸 1 Zwiebel
🔸 2 Knoblauchzehen
🔸 200g Cherrytomaten
🔸 150 ml Sahne
🔸 Parmesan nach Belieben
🔸 Salz & Pfeffer

Zubereitung:
1️⃣ Zwiebel und Knoblauch hacken und anbraten.
2️⃣ Gnocchi dazugeben und goldbraun braten.
3️⃣ Tomaten und Sahne zugeben, 5 Minuten köcheln.

Speichert euch das Rezept! 💾
#gnocchi #rezept #schnellekueche
https://www.instagram.com/p/abc123/`;

describe('parseRecipeText', () => {
  it('erkennt eine Antwort von ChatGPT mit Markdown', () => {
    const r = parseRecipeText(CHATGPT);
    expect(r.title).toBe('Ofengemüse mit Feta');
    expect(r.servings).toBe('2');
    expect(r.duration).toBe('40');
    expect(r.ingredients).toEqual([
      { name: 'Paprika', quantity: '2, rot und gelb', optional: false },
      { name: 'Zucchini', quantity: '1', optional: false },
      { name: 'Feta', quantity: '200 g', optional: false },
      { name: 'Olivenöl', quantity: '3 EL', optional: false },
      { name: 'Salz', quantity: '', optional: false },
      { name: 'Pfeffer', quantity: '', optional: false },
      { name: 'Getrockneter Oregano', quantity: '1 TL', optional: false },
    ]);
    expect(r.steps).toEqual([
      'Den Ofen auf 200 °C vorheizen.',
      'Gemüse schneiden: Paprika und Zucchini würfeln. Mit Öl und Gewürzen mischen.',
      'Feta darüberbröseln und 30 Minuten backen.',
    ]);
    expect(r.notes).toBe('Dazu passt frisches Baguette.');
  });

  it('erkennt eine Instagram-Beschreibung mit Emojis, Hashtags und Link', () => {
    const r = parseRecipeText(INSTAGRAM);
    expect(r.title).toBe('Cremige Gnocchi-Pfanne');
    expect(r.servings).toBe('2');
    expect(r.duration).toBe('');
    expect(r.ingredients.map((i) => [i.name, i.quantity])).toEqual([
      ['Gnocchi', '500 g'],
      ['Zwiebel', '1'],
      ['Knoblauchzehen', '2'],
      ['Cherrytomaten', '200 g'],
      ['Sahne', '150 ml'],
      ['Parmesan', 'nach belieben'],
      ['Salz', ''],
      ['Pfeffer', ''],
    ]);
    expect(r.steps).toEqual([
      'Zwiebel und Knoblauch hacken und anbraten.',
      'Gnocchi dazugeben und goldbraun braten.',
      'Tomaten und Sahne zugeben, 5 Minuten köcheln.',
    ]);
    expect(r.notes).toBe('Quelle: https://www.instagram.com/p/abc123/');
  });

  it('kommt ohne Überschriften aus: Mengen sind Zutaten, Nummern Schritte', () => {
    const r = parseRecipeText(
      [
        'Schnelle Tomatensuppe',
        '⏱ 20 min',
        '1 Dose Tomaten',
        '1 Zwiebel',
        '200 ml Gemüsebrühe',
        '1. Zwiebel anbraten.',
        '2. Tomaten und Brühe zugeben und pürieren.',
      ].join('\n'),
    );
    expect(r.title).toBe('Schnelle Tomatensuppe');
    expect(r.duration).toBe('20');
    expect(r.ingredients.map((i) => i.name)).toEqual(['Tomaten', 'Zwiebel', 'Gemüsebrühe']);
    expect(r.steps).toHaveLength(2);
  });

  it('nimmt Fließtext nach der Zutatenliste als Zubereitung', () => {
    const r = parseRecipeText(
      [
        'Zutaten:',
        '- 250 g Spaghetti',
        '- 2 Eier',
        'Die Nudeln kochen und mit den verquirlten Eiern vermischen.',
      ].join('\n'),
    );
    expect(r.ingredients.map((i) => i.name)).toEqual(['Spaghetti', 'Eier']);
    expect(r.steps).toEqual(['Die Nudeln kochen und mit den verquirlten Eiern vermischen.']);
  });

  it('liest Gesamtzeit vor Einzelzeiten und Stunden', () => {
    expect(
      parseRecipeText('Brot\nVorbereitung: 15 Min. | Backzeit: 1 Std. | Gesamtzeit: 75 Min.')
        .duration,
    ).toBe('75');
    expect(parseRecipeText('Braten\nZubereitungszeit: 1,5 Stunden').duration).toBe('90');
  });

  it('überspringt Zwischenüberschriften in der Zutatenliste', () => {
    const r = parseRecipeText(
      ['Zutaten', 'Für den Teig:', '200 g Mehl', 'Für die Soße:', '1 Becher Sahne'].join('\n'),
    );
    expect(r.ingredients.map((i) => i.name)).toEqual(['Mehl', 'Sahne']);
  });

  it('liefert für leeren Text ein leeres Ergebnis', () => {
    expect(parseRecipeText('')).toEqual({
      title: '',
      servings: '',
      duration: '',
      ingredients: [],
      steps: [],
      notes: '',
    });
  });
});

describe('parseIngredientLine', () => {
  it.each([
    ['500 g Hackfleisch', 'Hackfleisch', '500 g'],
    ['200g Mehl (Type 405)', 'Mehl', '200 g, Type 405'],
    ['1 Zwiebel, fein gewürfelt', 'Zwiebel', '1, fein gewürfelt'],
    ['½ Bund Petersilie', 'Petersilie', '½ Bund'],
    ['1 1/2 TL Salz', 'Salz', '1 1/2 TL'],
    ['2-3 EL Olivenöl', 'Olivenöl', '2-3 EL'],
    ['ca. 100 ml Milch', 'Milch', 'ca. 100 ml'],
    ['eine Prise Zucker', 'Zucker', 'eine Prise'],
    ['etwas Butter für die Form', 'Butter', 'etwas, für die form'],
    ['Mehl: 200 g', 'Mehl', '200 g'],
    ['2x Eier', 'Eier', '2'],
    ['Eier Größe M', 'Eier Größe M', ''],
    ['3 Lauchstangen', 'Lauchstangen', '3'],
    ['6 EL Öl (neutrales (z.B. Sonnenblumenöl))', 'Öl', '6 EL, neutrales (z.B. Sonnenblumenöl)'],
    ['200 g Mehl )', 'Mehl', '200 g'],
  ])('%s → %s / %s', (line, name, quantity) => {
    expect(parseIngredientLine(line)).toEqual([{ name, quantity, optional: false }]);
  });

  it('erkennt optionale Zutaten', () => {
    expect(parseIngredientLine('Chili (optional)')).toEqual([
      { name: 'Chili', quantity: '', optional: true },
    ]);
  });

  it('teilt nur echte Aufzählungen ohne Menge', () => {
    expect(parseIngredientLine('Salz, Pfeffer, Paprikapulver').map((i) => i.name)).toEqual([
      'Salz',
      'Pfeffer',
      'Paprikapulver',
    ]);
    expect(parseIngredientLine('Salz und frisch gemahlener Pfeffer')).toHaveLength(1);
  });
});

const catalog = ['Zwiebeln', 'Eier', 'Knoblauch', 'Champignons', 'Tomaten', 'Tomatenmark'].map(
  (name, index) => ({ id: `i${index}`, name, nameNormalized: normalizeItemName(name) }),
);

describe('resolveIngredient', () => {
  it('findet Einzahl und Mehrzahl', () => {
    expect(resolveIngredient('Zwiebel', catalog)).toEqual({
      itemId: 'i0',
      name: 'Zwiebeln',
      extra: '',
    });
    expect(resolveIngredient('Ei', catalog).itemId).toBe('i1');
  });

  it('macht aus „Ei“ nicht „Eis“', () => {
    const withIce = [{ id: 'x', name: 'Eis', nameNormalized: normalizeItemName('Eis') }];
    expect(resolveIngredient('Ei', withIce).itemId).toBeNull();
    expect(resolveIngredient('Ei', [...withIce, ...catalog]).itemId).toBe('i1');
  });

  it('macht aus Knoblauchzehen den Artikel Knoblauch', () => {
    expect(resolveIngredient('Knoblauchzehen', catalog)).toEqual({
      itemId: 'i2',
      name: 'Knoblauch',
      extra: 'Zehen',
    });
  });

  it('lässt beschreibende Wörter weg, auch bei neuen Artikeln', () => {
    expect(resolveIngredient('frische Champignons', catalog)).toEqual({
      itemId: 'i3',
      name: 'Champignons',
      extra: 'frische',
    });
    expect(resolveIngredient('Getrockneter Oregano', catalog)).toEqual({
      itemId: null,
      name: 'Oregano',
      extra: 'Getrockneter',
    });
  });

  it('verwechselt keine zusammengesetzten Wörter', () => {
    expect(resolveIngredient('Tomatenmark', catalog).itemId).toBe('i5');
    expect(resolveIngredient('Passierte Tomaten', catalog).itemId).toBeNull();
  });
});

describe('draftFromParsed', () => {
  it('ordnet zu und fasst doppelte Zutaten zusammen', () => {
    const draft = draftFromParsed(
      {
        title: 'Test',
        servings: '2',
        duration: '',
        notes: '',
        ingredients: [
          { name: 'Zwiebel', quantity: '1', optional: false },
          { name: 'Knoblauchzehen', quantity: '2', optional: false },
          { name: 'Zwiebeln', quantity: '2', optional: false },
          { name: 'Chili', quantity: '', optional: true },
        ],
        steps: ['Schneiden.'],
      },
      catalog,
    );
    expect(draft.ingredients.map((i) => [i.itemId, i.name, i.quantity, i.optional])).toEqual([
      ['i0', 'Zwiebeln', '1 + 2', false],
      ['i2', 'Knoblauch', '2 Zehen', false],
      [null, 'Chili', '', true],
    ]);
    expect(draft.steps.map((s) => s.text)).toEqual(['Schneiden.']);
    expect(draft.servings).toBe('2');
  });
});
