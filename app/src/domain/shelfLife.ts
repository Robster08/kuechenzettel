import { normalizeItemName } from './names';
import { toIsoDate } from './pantry';

/**
 * Geschätzte Haltbarkeit frischer Ware in Tagen ab dem Einkauf, bei üblicher Lagerung
 * (Kühlschrank bzw. Obstschale). Grundlage sind Ratgeber; wo sie eine Spanne nennen, gilt eher
 * das untere Ende – die App soll warnen, bevor etwas schimmelt, nicht danach.
 *
 * Quellen (Stand Dezember 2026):
 * - BMLUK = österreichisches Landwirtschaftsministerium, „Lagerung von Obst und Gemüse“
 * - BZfE = Bundeszentrum für Ernährung, Lagerhinweise Obst und Gemüse
 * - Ratgeber = Ökotest/Bosch (Kräuter), Utopia (Gurken)
 * - Erfahrung = keine Tagesangabe in den Quellen gefunden, vorsichtiger Erfahrungswert
 *
 * Verglichen wird wie bei der Kategorie mit dem Wortende („Cherrytomaten“ → „tomaten“).
 * Lang Haltbares (Kartoffeln, Zwiebeln, Knoblauch, Kohlköpfe, Kürbis) und Kräuter, die es oft
 * auch getrocknet gibt (Thymian, Rosmarin, Oregano), bekommen bewusst keine Schätzung.
 */
export const SHELF_LIFE_DAYS: [days: number | null, words: string[]][] = [
  // Ausnahmen: enden wie frische Ware, sind es aber nicht („Knoblauch“, „Glühbirnen“)
  [null, ['knoblauch', 'gluehbirne', 'gluehbirnen']],
  // BZfE: Beeren und rohe Pilze 1–2 Tage; BMLUK: Bohnen bis 2 Tage
  [
    2,
    [
      'beeren',
      'erdbeeren',
      'himbeeren',
      'brombeeren',
      'pilze',
      'champignons',
      'egerlinge',
      'pfifferlinge',
      'gruene bohnen',
      'buschbohnen',
      'brechbohnen',
      'stangenbohnen',
      'fisolen',
    ],
  ],
  // BMLUK: Brokkoli bis 3, Kirschen 2–3 Tage; Erfahrung: Spargel, Sprossen, Kresse, Bärlauch
  [3, ['brokkoli', 'kirschen', 'spargel', 'sprossen', 'kresse', 'baerlauch']],
  // Ratgeber: Basilikum nur wenige Tage; BMLUK: Rettich 3–4; Erfahrung: Radieschen, Avocado
  [4, ['basilikum', 'radieschen', 'rettich', 'avocado', 'avocados']],
  // BMLUK: Blattsalat, Spinat, Mangold bis 5; Utopia: Gurke 4–5; Ratgeber: weiche Kräuter
  // 4–7 Tage; BMLUK: Steinobst und Heidelbeeren 2–10; Erfahrung: Blumenkohl, Aubergine,
  // Bananen, Mango, Ananas
  [
    5,
    [
      'salat',
      'rucola',
      'rauke',
      'spinat',
      'mangold',
      'gurke',
      'gurken',
      'petersilie',
      'schnittlauch',
      'koriander',
      'dill',
      'minze',
      'kerbel',
      'heidelbeeren',
      'blaubeeren',
      'pfirsich',
      'pfirsiche',
      'nektarine',
      'nektarinen',
      'aprikose',
      'aprikosen',
      'pflaumen',
      'zwetschgen',
      'blumenkohl',
      'aubergine',
      'auberginen',
      'banane',
      'bananen',
      'mango',
      'mangos',
      'ananas',
    ],
  ],
  // BMLUK: Zucchini und Frühlingszwiebeln bis 1 Woche, Trauben 2–10 Tage;
  // Erfahrung: Tomaten, Paprika, Lauch, Fenchel, Kohlrabi, Staudensellerie, Birnen
  [
    7,
    [
      'tomate',
      'tomaten',
      'paprika',
      'zucchini',
      'fruehlingszwiebeln',
      'lauchzwiebeln',
      'lauch',
      'porree',
      'fenchel',
      'kohlrabi',
      'staudensellerie',
      'birne',
      'birnen',
      'trauben',
    ],
  ],
  // BMLUK: reife Kiwis bis 2 Wochen
  [14, ['kiwi', 'kiwis']],
  // BMLUK: Wurzelgemüse bis 3 Wochen, Ingwer und Zitrusfrüchte mehrere Wochen;
  // Erfahrung: Äpfel
  [
    21,
    [
      'karotte',
      'karotten',
      'moehre',
      'moehren',
      'rote bete',
      'rote beete',
      'pastinaken',
      'ingwer',
      'apfel',
      'aepfel',
      'zitrone',
      'zitronen',
      'limette',
      'limetten',
      'orange',
      'orangen',
      'mandarinen',
      'clementinen',
      'grapefruit',
    ],
  ],
];

/** Wortteile, die auf verarbeitete Ware hindeuten (Konserve, Tiefkühl, getrocknet …). */
const PROCESSED = [
  'tiefkuehl',
  'gefroren',
  'getrocknet',
  'trocken',
  'gehackt',
  'passiert',
  'dose',
  'glas',
  'eingelegt',
  'gewuerz',
  'essig',
  'rahm',
  'goji',
];

/** Geschätzte Haltbarkeit in Tagen oder null (kein frisches Obst/Gemüse bekannt). */
export function estimateShelfLifeDays(name: string): number | null {
  const normalized = normalizeItemName(name);
  if (!normalized) return null;
  if (/^tk[ -]/.test(normalized) || PROCESSED.some((p) => normalized.includes(p))) return null;

  let best: { length: number; days: number | null } | null = null;
  for (const [days, words] of SHELF_LIFE_DAYS) {
    for (const word of words) {
      if (word.length > (best?.length ?? 0) && normalized.endsWith(word)) {
        best = { length: word.length, days };
      }
    }
  }
  return best?.days ?? null;
}

/** Geschätztes MHD (`JJJJ-MM-TT`) für frische Ware, die heute gekauft wurde – sonst null. */
export function estimateBestBefore(name: string, today: Date): string | null {
  const days = estimateShelfLifeDays(name);
  if (days === null) return null;
  return toIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));
}
