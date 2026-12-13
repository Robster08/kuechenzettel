/**
 * Alle Texte der Oberfläche an einer Stelle (App-Sprache: nur Deutsch).
 * Bezeichner im Code sind englisch, die Werte deutsch.
 */
export const de = {
  appName: 'Küchenzettel',
  tabs: {
    shoppingList: 'Liste',
    pantry: 'Vorrat',
    recipes: 'Rezepte',
  },
  placeholder: {
    shoppingList: 'Hier entsteht die gemeinsame Einkaufsliste (Meilenstein M1).',
    pantry: 'Hier entsteht die Vorratsübersicht (Meilenstein M2).',
    recipes: 'Hier entstehen eure Rezepte (Meilenstein M3).',
  },
  pantryStatus: {
    available: 'da',
    low: 'knapp',
    empty: 'leer',
  },
  config: {
    missingSupabase:
      'Supabase ist nicht konfiguriert. Bitte .env.local anlegen (siehe .env.example).',
  },
} as const;
