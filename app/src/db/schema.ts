/**
 * Lokales SQLite-Schema (Drizzle). Spiegelt die synchronisierten Tabellen aus
 * supabase/migrations – gleiche Tabellen- und Spaltennamen, damit Sync-Patches 1:1 passen.
 *
 * Abweichungen zu Postgres, weil SQLite weniger Typen kennt:
 * - uuid, timestamptz und date → text (ISO-Zeichenketten)
 * - boolean → integer (0/1), in Drizzle als `mode: 'boolean'`
 * - text[] (recipe.tags) → text mit JSON
 *
 * Nach Änderungen: `npm run db:generate` (erzeugt eine neue Migration in src/db/migrations).
 */
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Sync-Spalten jeder Tabelle (siehe docs/datenmodell.md, Grundsatz 5). */
const syncColumns = {
  createdAt: text('created_at').notNull(),
  // Lokal: Zeitpunkt der letzten lokalen Änderung; nach dem Abgleich der Wert vom Server.
  updatedAt: text('updated_at').notNull(),
  updatedBy: text('updated_by'),
  deletedAt: text('deleted_at'),
};

export const category = sqliteTable(
  'category',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    ...syncColumns,
  },
  (t) => [index('category_household_idx').on(t.householdId)],
);

export const storageLocation = sqliteTable(
  'storage_location',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    ...syncColumns,
  },
  (t) => [index('storage_location_household_idx').on(t.householdId)],
);

export const item = sqliteTable(
  'item',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    name: text('name').notNull(),
    nameNormalized: text('name_normalized').notNull(),
    categoryId: text('category_id'),
    defaultLocationId: text('default_location_id'),
    trackInPantry: integer('track_in_pantry', { mode: 'boolean' }).notNull().default(true),
    autoAddToList: integer('auto_add_to_list', { mode: 'boolean' }).notNull().default(true),
    ...syncColumns,
  },
  (t) => [
    // Wie auf dem Server: ein Name je Haushalt unter den nicht gelöschten Artikeln.
    uniqueIndex('item_household_name_unique')
      .on(t.householdId, t.nameNormalized)
      .where(sql`deleted_at is null`),
  ],
);

export const pantryItem = sqliteTable(
  'pantry_item',
  {
    id: text('id').primaryKey(), // deterministisch: perItemId('pantry_item', …)
    householdId: text('household_id').notNull(),
    itemId: text('item_id').notNull(),
    locationId: text('location_id'),
    status: text('status', { enum: ['available', 'low', 'empty'] })
      .notNull()
      .default('available'),
    bestBefore: text('best_before'),
    ...syncColumns,
  },
  (t) => [uniqueIndex('pantry_item_household_item_unique').on(t.householdId, t.itemId)],
);

export const shoppingItem = sqliteTable(
  'shopping_item',
  {
    id: text('id').primaryKey(), // deterministisch: perItemId('shopping_item', …)
    householdId: text('household_id').notNull(),
    itemId: text('item_id').notNull(),
    state: text('state', { enum: ['open', 'done', 'removed'] })
      .notNull()
      .default('open'),
    note: text('note'),
    source: text('source', { enum: ['manual', 'pantry', 'recipe', 'plan'] })
      .notNull()
      .default('manual'),
    recipeId: text('recipe_id'),
    addedBy: text('added_by'),
    doneAt: text('done_at'),
    doneBy: text('done_by'),
    ...syncColumns,
  },
  (t) => [uniqueIndex('shopping_item_household_item_unique').on(t.householdId, t.itemId)],
);

/** Ein abgeglichener Kassenbon; die ID kommt aus `receiptId()` (domain/ids.ts). */
export const receipt = sqliteTable('receipt', {
  id: text('id').primaryKey(),
  householdId: text('household_id').notNull(),
  purchasedAt: text('purchased_at').notNull(),
  /** Bezahlte Summe in Cent, nach allen Rabatten. */
  totalCents: integer('total_cents').notNull(),
  ...syncColumns,
});

export const purchase = sqliteTable(
  'purchase',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    itemId: text('item_id').notNull(),
    purchasedAt: text('purchased_at').notNull(),
    purchasedBy: text('purchased_by'),
    /** Gekaufte Menge laut Kassenbon („2 × 500 g“); null, wenn nur abgehakt. */
    quantity: text('quantity'),
    /** Namen auf dem Bon, einer je Zeile – daran erkennt der nächste Import den Artikel. */
    receiptNames: text('receipt_names'),
    /** Bezahlter Preis in Cent, Rabatt auf den Artikel abgezogen; null = nicht bekannt. */
    priceCents: integer('price_cents'),
    /** Bon, von dem der Preis stammt. */
    receiptId: text('receipt_id'),
    ...syncColumns,
  },
  (t) => [index('purchase_household_item_idx').on(t.householdId, t.itemId)],
);

export const recipe = sqliteTable(
  'recipe',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    title: text('title').notNull(),
    servings: integer('servings'),
    durationMinutes: integer('duration_minutes'),
    notes: text('notes'),
    tags: text('tags', { mode: 'json' }).$type<string[]>().notNull().default([]),
    photoPath: text('photo_path'),
    sourceUrl: text('source_url'),
    ...syncColumns,
  },
  (t) => [index('recipe_household_idx').on(t.householdId)],
);

export const recipeIngredient = sqliteTable(
  'recipe_ingredient',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    recipeId: text('recipe_id').notNull(),
    itemId: text('item_id').notNull(),
    quantity: text('quantity'),
    optional: integer('optional', { mode: 'boolean' }).notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    ...syncColumns,
  },
  (t) => [index('recipe_ingredient_recipe_idx').on(t.recipeId)],
);

export const recipeStep = sqliteTable(
  'recipe_step',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    recipeId: text('recipe_id').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    text: text('text').notNull(),
    ...syncColumns,
  },
  (t) => [index('recipe_step_recipe_idx').on(t.recipeId)],
);

/** Planeintrag (V2): Rezept oder Freitext je Tag und Mahlzeit; Reste verweisen auf den Kochtag. */
export const mealPlanEntry = sqliteTable(
  'meal_plan_entry',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    /** Kalendertag als `YYYY-MM-DD` (ohne Uhrzeit, ohne Zeitzone). */
    date: text('date').notNull(),
    meal: text('meal', { enum: ['lunch', 'dinner'] }).notNull(),
    recipeId: text('recipe_id'),
    freeText: text('free_text'),
    servings: integer('servings'),
    leftoversOfId: text('leftovers_of_id'),
    ...syncColumns,
  },
  (t) => [index('meal_plan_entry_date_idx').on(t.householdId, t.date)],
);

/**
 * Haushaltsprofil (V3, K1): eine Zeile je Haushalt mit `id = household_id`, Kontext für die KI.
 * Alle Angaben optional (null = keine Angabe).
 */
export const householdProfile = sqliteTable('household_profile', {
  id: text('id').primaryKey(),
  householdId: text('household_id').notNull(),
  diet: text('diet', { enum: ['omnivore', 'vegetarian', 'pescetarian', 'vegan'] }),
  intolerances: text('intolerances'),
  dislikes: text('dislikes'),
  favorites: text('favorites'),
  cookingTimeWeekdayMin: integer('cooking_time_weekday_min'),
  cookingTimeWeekendMin: integer('cooking_time_weekend_min'),
  leftoversWanted: integer('leftovers_wanted', { mode: 'boolean' }),
  ...syncColumns,
});

/**
 * Outbox: lokale Änderungen, die noch zum Server müssen (Reihenfolge = id).
 * Ein Eintrag ist ein Patch `{table, rowId, fields}` mit nur den geänderten Spalten
 * (Spaltennamen wie in Postgres). Abgearbeitet wird sie von der Sync-Engine (src/sync).
 */
export const outbox = sqliteTable('outbox', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /**
   * Haushalt der geänderten Zeile: Gesendet wird nur, was zum angemeldeten Haushalt gehört.
   * null = vor dem 23.12.2026 geschrieben, gilt für den angemeldeten Haushalt.
   */
  householdId: text('household_id'),
  tableName: text('table_name').notNull(),
  rowId: text('row_id').notNull(),
  fields: text('fields', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  clientTime: text('client_time').notNull(),
  /** Vom Server dauerhaft abgelehnt (Code und Meldung) – wird nicht erneut gesendet. */
  error: text('error'),
});

/** Alle synchronisierten Tabellen, nach Postgres-Namen – für Sync und Outbox. */
export const syncedTables = {
  category,
  storage_location: storageLocation,
  item,
  pantry_item: pantryItem,
  shopping_item: shoppingItem,
  receipt,
  purchase,
  recipe,
  recipe_ingredient: recipeIngredient,
  recipe_step: recipeStep,
  meal_plan_entry: mealPlanEntry,
  household_profile: householdProfile,
} as const;

export type SyncedTableName = keyof typeof syncedTables;
