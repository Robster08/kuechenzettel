/**
 * Rezeptkategorien: feste Liste, je Rezept mehrere möglich. Gespeichert werden die englischen
 * Schlüssel in `recipe.tags`, die deutschen Namen stehen in `de.ts`. Unbekannte Schlüssel (z. B.
 * von einer neueren App-Version) werden ignoriert. „Schnell“ ist keine Kategorie, sondern ein
 * Filter aus der Kochzeit.
 */
export const RECIPE_CATEGORIES = [
  'breakfast',
  'main',
  'pasta',
  'soup',
  'salad',
  'side',
  'snack',
  'baking',
  'dessert',
] as const;

export type RecipeCategory = (typeof RECIPE_CATEGORIES)[number];

/** Bis zu dieser Kochzeit (Minuten) gilt ein Rezept als „schnell“. */
export const QUICK_MAX_MINUTES = 30;

/** Filter der Rezeptübersicht: alle, schnelle oder eine Kategorie. */
export type RecipeFilter = 'all' | 'quick' | RecipeCategory;

/** Bekannte Kategorien aus `tags`, ohne Doppelte, in der Reihenfolge der Liste. */
export function cleanCategories(tags: unknown): RecipeCategory[] {
  if (!Array.isArray(tags)) return [];
  return RECIPE_CATEGORIES.filter((c) => tags.includes(c));
}

/** Kategorie an- oder abwählen; das Ergebnis bleibt in der Reihenfolge der Liste. */
export function toggleCategory(
  categories: RecipeCategory[],
  category: RecipeCategory,
): RecipeCategory[] {
  const next = categories.includes(category)
    ? categories.filter((c) => c !== category)
    : [...categories, category];
  return cleanCategories(next);
}

export function isQuick(durationMinutes: number | null): boolean {
  return durationMinutes !== null && durationMinutes <= QUICK_MAX_MINUTES;
}

type Filterable = { categories: RecipeCategory[]; durationMinutes: number | null };

export function matchesFilter(recipe: Filterable, filter: RecipeFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'quick') return isQuick(recipe.durationMinutes);
  return recipe.categories.includes(filter);
}

/**
 * Filter für die Chip-Leiste mit Anzahl: „Alle“ immer, „Schnell“ und Kategorien nur, wenn
 * mindestens ein Rezept passt.
 */
export function filterOptions(recipes: Filterable[]): { filter: RecipeFilter; count: number }[] {
  const options: { filter: RecipeFilter; count: number }[] = [
    { filter: 'all', count: recipes.length },
  ];
  for (const filter of ['quick', ...RECIPE_CATEGORIES] as const) {
    const count = recipes.filter((r) => matchesFilter(r, filter)).length;
    if (count > 0) options.push({ filter, count });
  }
  return options;
}

/** Gewählter Filter, der nicht mehr angeboten wird (letztes Rezept geändert), fällt auf „Alle“. */
export function availableFilter(
  filter: RecipeFilter,
  options: { filter: RecipeFilter }[],
): RecipeFilter {
  return options.some((o) => o.filter === filter) ? filter : 'all';
}
