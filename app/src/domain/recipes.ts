/**
 * Regeln für Rezepte (reine Funktionen, ohne Datenbank).
 * Fachliche Grundlage: docs/produktanforderungen.md (D1–D3), docs/datenmodell.md (Rezept).
 */
import { normalizeItemName } from './names';
import type { RecipeCategory } from './recipeCategories';
import { decideAdd, type PantryStatus, type ShoppingSource, type ShoppingState } from './shopping';

// ---------------------------------------------------------------------------
// Formular-Entwurf
// ---------------------------------------------------------------------------

/** Zutat im Formular. `id` null = neu; `itemId` null = Artikel wird beim Speichern gesucht/angelegt. */
export type DraftIngredient = {
  /** Stabiler Schlüssel für die Anzeige (React), auch für noch nicht gespeicherte Zeilen. */
  key: string;
  id: string | null;
  itemId: string | null;
  name: string;
  quantity: string;
  optional: boolean;
};

export type DraftStep = { key: string; id: string | null; text: string };

/** Alles, was das Formular bearbeitet – Zahlen noch als Text, wie eingegeben. */
export type RecipeDraft = {
  title: string;
  servings: string;
  duration: string;
  notes: string;
  categories: RecipeCategory[];
  ingredients: DraftIngredient[];
  steps: DraftStep[];
};

export function emptyDraft(): RecipeDraft {
  return {
    title: '',
    servings: '',
    duration: '',
    notes: '',
    categories: [],
    ingredients: [],
    steps: [],
  };
}

export type RecipeProblem = 'titleEmpty' | 'servingsInvalid' | 'durationInvalid';

/**
 * Ganze Zahl aus einem Eingabefeld: leer → null, ungültig oder kleiner `min` → undefined.
 */
export function parseWholeNumber(text: string, min: number): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  return value >= min ? value : undefined;
}

/** Prüft den Entwurf: Titel Pflicht, Portionen ≥ 1, Zeit ≥ 0 Minuten (beides optional). */
export function checkRecipe(draft: RecipeDraft): RecipeProblem[] {
  const problems: RecipeProblem[] = [];
  if (draft.title.trim() === '') problems.push('titleEmpty');
  if (parseWholeNumber(draft.servings, 1) === undefined) problems.push('servingsInvalid');
  if (parseWholeNumber(draft.duration, 0) === undefined) problems.push('durationInvalid');
  return problems;
}

/** Spalten der Tabelle `recipe`, wie sie aus dem Formular gespeichert werden. */
export type RecipeFields = {
  title: string;
  servings: number | null;
  durationMinutes: number | null;
  notes: string | null;
  /** Kategorien (siehe `recipeCategories.ts`). */
  tags: string[];
};

/** Macht aus dem (geprüften) Entwurf die zu speichernden Felder – getrimmt, leer = null. */
export function recipeFields(draft: RecipeDraft): RecipeFields {
  const notes = draft.notes.trim();
  return {
    title: draft.title.trim(),
    servings: parseWholeNumber(draft.servings, 1) ?? null,
    durationMinutes: parseWholeNumber(draft.duration, 0) ?? null,
    notes: notes === '' ? null : notes,
    tags: [...draft.categories],
  };
}

/** Zutaten mit Namen und Schritte mit Text – leere Zeilen werden nicht gespeichert. */
export function filledIngredients(draft: RecipeDraft): DraftIngredient[] {
  return draft.ingredients.filter((i) => i.name.trim() !== '');
}

export function filledSteps(draft: RecipeDraft): DraftStep[] {
  return draft.steps.filter((s) => s.text.trim() !== '');
}

/** Steht dieser Artikel (per Id oder gleichem Namen) schon unter den Zutaten? */
export function hasIngredient(draft: RecipeDraft, itemId: string | null, name: string): boolean {
  const normalized = normalizeItemName(name);
  return draft.ingredients.some(
    (i) => (itemId !== null && i.itemId === itemId) || normalizeItemName(i.name) === normalized,
  );
}

/** Verschiebt ein Element um `delta` Plätze (Pfeile im Formular); außerhalb → unverändert. */
export function moveInList<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved as T);
  return next;
}

// ---------------------------------------------------------------------------
// Speichern: nur Änderungen schreiben
// ---------------------------------------------------------------------------

/** Gleich – Listen (z. B. Kategorien) elementweise. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  return a === b;
}

/** Nur die Felder, die sich geändert haben (für sparsame Patches in der Outbox). */
export function changedFields<T extends Record<string, unknown>>(before: T, after: T): Partial<T> {
  const changes: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (!sameValue(before[key], after[key])) changes[key] = after[key];
  }
  return changes;
}

export type RowChanges<F extends Record<string, unknown>> = {
  insert: (F & { sortOrder: number })[];
  update: { id: string; changes: Partial<F & { sortOrder: number }> }[];
  remove: string[];
};

/**
 * Vergleicht gespeicherte Zeilen (Zutaten oder Schritte) mit dem Formular. Die Reihenfolge im
 * Formular wird zu `sortOrder` (0, 1, 2 …). Ergebnis: neue Zeilen, geänderte Felder je
 * bestehender Zeile und Zeilen, die im Formular fehlen (→ `deleted_at`). So ändert Speichern
 * nur, was der Nutzer angefasst hat – bearbeiten beide Geräte verschiedene Schritte, kollidiert
 * nichts.
 */
export function diffRows<F extends Record<string, unknown>>(
  existing: ({ id: string; sortOrder: number } & F)[],
  wanted: ({ id: string | null } & F)[],
): RowChanges<F> {
  const byId = new Map(existing.map((row) => [row.id, row]));
  const result: RowChanges<F> = { insert: [], update: [], remove: [] };
  const kept = new Set<string>();

  wanted.forEach((row, sortOrder) => {
    const { id, ...fields } = row;
    const next = { ...(fields as unknown as F), sortOrder };
    const before = id === null ? undefined : byId.get(id);
    if (!before || id === null) {
      result.insert.push(next);
      return;
    }
    kept.add(id);
    // changedFields vergleicht nur die Schlüssel von `next` – die Id spielt keine Rolle.
    const changes = changedFields(before as F & { sortOrder: number }, next);
    if (Object.keys(changes).length > 0) result.update.push({ id, changes });
  });

  for (const row of existing) if (!kept.has(row.id)) result.remove.push(row.id);
  return result;
}

// ---------------------------------------------------------------------------
// Übersicht
// ---------------------------------------------------------------------------

/**
 * Rezepte nach Titel oder Zutat filtern (ohne Groß-/Kleinschreibung und Umlaut-Unterschiede):
 * „feta“ findet „Ofengemüse“, wenn Feta darin vorkommt.
 */
export function filterRecipes<T extends { title: string; ingredientNames?: string[] }>(
  recipes: T[],
  query: string,
): T[] {
  const q = normalizeItemName(query);
  if (q === '') return recipes;
  return recipes.filter(
    (r) =>
      normalizeItemName(r.title).includes(q) ||
      (r.ingredientNames ?? []).some((name) => normalizeItemName(name).includes(q)),
  );
}

// ---------------------------------------------------------------------------
// Abgleich mit dem Vorrat (D2)
// ---------------------------------------------------------------------------

/**
 * Was der Vorrat über eine Zutat weiß: Status aus dem Vorrat, `unknown` = nicht im Vorrat,
 * `untracked` = Artikel wird bewusst nicht im Vorrat geführt (zählt weder als da noch als fehlend).
 */
export type IngredientAvailability = PantryStatus | 'unknown' | 'untracked';

export function ingredientAvailability(
  trackInPantry: boolean,
  pantryStatus: PantryStatus | null,
): IngredientAvailability {
  if (!trackInPantry) return 'untracked';
  return pantryStatus ?? 'unknown';
}

/** Fehlt die Zutat zum Kochen? Knapp zählt mit (wie im Auswahlblatt, D3). */
export function isMissing(availability: IngredientAvailability): boolean {
  return availability === 'empty' || availability === 'low' || availability === 'unknown';
}

/**
 * Zählt da und fehlend für die Anzeige „✓ 5 da · 3 fehlen“ und „Alles da“. Optionale und nicht
 * geführte Zutaten zählen nicht mit – sie sollen ein Rezept nicht als unvollständig markieren.
 */
export function countAvailability(
  ingredients: { availability: IngredientAvailability; optional: boolean }[],
): { available: number; missing: number } {
  let available = 0;
  let missing = 0;
  for (const i of ingredients) {
    if (i.optional || i.availability === 'untracked') continue;
    if (isMissing(i.availability)) missing++;
    else available++;
  }
  return { available, missing };
}

/** Eine Zutat mit dem, was die Übersicht braucht (eine Zeile je Zutat, aus der Datenbank). */
export type IngredientStatusRow = {
  recipeId: string;
  name: string;
  optional: boolean;
  trackInPantry: boolean;
  pantryStatus: PantryStatus | null;
};

/**
 * Ergänzt die Rezepte der Übersicht um Zahl und Namen der Zutaten (für die Suche) und um die
 * Zahl fehlender Zutaten (für „Alles da“ bzw. „3 fehlen“).
 */
export function summarizeRecipes<R extends { id: string }>(
  recipes: R[],
  rows: IngredientStatusRow[],
): (R & { ingredientCount: number; ingredientNames: string[]; missing: number })[] {
  const byRecipe = new Map<string, IngredientStatusRow[]>();
  for (const row of rows) {
    const list = byRecipe.get(row.recipeId);
    if (list) list.push(row);
    else byRecipe.set(row.recipeId, [row]);
  }
  return recipes.map((r) => {
    const ingredients = byRecipe.get(r.id) ?? [];
    const { missing } = countAvailability(
      ingredients.map((i) => ({
        availability: ingredientAvailability(i.trackInPantry, i.pantryStatus),
        optional: i.optional,
      })),
    );
    return {
      ...r,
      ingredientCount: ingredients.length,
      ingredientNames: ingredients.map((i) => i.name),
      missing,
    };
  });
}

// ---------------------------------------------------------------------------
// Gekocht (D4)
// ---------------------------------------------------------------------------

/** Was nach dem Kochen gewählt werden kann; keine Wahl = unverändert. */
export type CookedChoice = 'low' | 'empty';

/**
 * Zutaten, die „Gekocht“ anbietet: nur solche, die im Vorrat stehen (sonst gibt es keinen Status
 * zum Ändern). Jeder Vorratseintrag nur einmal, auch wenn die Zutat doppelt im Rezept steht.
 */
export function cookableIngredients<
  T extends { pantryItemId: string | null; availability: IngredientAvailability },
>(ingredients: T[]): (T & { pantryItemId: string; availability: PantryStatus })[] {
  const seen = new Set<string>();
  const result: (T & { pantryItemId: string; availability: PantryStatus })[] = [];
  for (const i of ingredients) {
    if (i.pantryItemId === null || seen.has(i.pantryItemId)) continue;
    if (i.availability !== 'available' && i.availability !== 'low' && i.availability !== 'empty') {
      continue;
    }
    seen.add(i.pantryItemId);
    result.push({ ...i, pantryItemId: i.pantryItemId, availability: i.availability });
  }
  return result;
}

/**
 * Aus den Wahlen im Blatt die Statusänderungen: nur gewählte Zutaten, deren Status sich wirklich
 * ändert (leer bleibt leer → keine Änderung).
 */
export function cookedStatusChanges(
  ingredients: { pantryItemId: string; availability: PantryStatus }[],
  choices: Record<string, CookedChoice | undefined>,
): { pantryItemId: string; status: CookedChoice }[] {
  const changes: { pantryItemId: string; status: CookedChoice }[] = [];
  for (const i of ingredients) {
    const choice = choices[i.pantryItemId];
    if (choice && choice !== i.availability)
      changes.push({ pantryItemId: i.pantryItemId, status: choice });
  }
  return changes;
}

// ---------------------------------------------------------------------------
// Rezept → Einkaufsliste (D3)
// ---------------------------------------------------------------------------

/** Im Auswahlblatt vorausgewählt: fehlende Pflicht-Zutaten (leer, knapp, unbekannt). */
export function preselectForList(availability: IngredientAvailability, optional: boolean): boolean {
  return !optional && isMissing(availability);
}

/** Spezifikation des Listeneintrags: „500 g · Lasagne“, ohne Menge nur „Lasagne“. */
export function recipeNote(quantity: string | null, recipeTitle: string): string {
  const q = quantity?.trim();
  return q ? `${q} · ${recipeTitle.trim()}` : recipeTitle.trim();
}

/** Ein bestehender Listeneintrag, soweit für „Rezept → Liste“ wichtig. */
export type ExistingListEntry = {
  state: ShoppingState;
  note: string | null;
  source: ShoppingSource;
};

/** Was mit dem (je Artikel einzigen) Listeneintrag geschieht. */
export type RecipeListChange =
  | { kind: 'create'; note: string }
  | { kind: 'update'; changes: Partial<{ state: 'open'; note: string | null; source: 'recipe' }> }
  | { kind: 'none' };

/**
 * Setzt eine Zutat auf die Liste (D3). Fehlt der Eintrag → anlegen; erledigt/entfernt → wieder
 * öffnen mit Quelle Rezept und neuer Spezifikation; schon offen → Spezifikation anhängen statt
 * doppelt anlegen. Stand er nur automatisch vom Vorrat drauf, wird die Quelle „Rezept“ – sonst
 * nähme die Regel „Vorrat wieder da“ ihn von der Liste, obwohl das Rezept ihn braucht.
 * Von Hand angelegte Einträge behalten ihre Quelle.
 */
export function recipeListChange(
  existing: ExistingListEntry | null,
  note: string,
): RecipeListChange {
  const decision = decideAdd(existing, note);
  if (decision.kind === 'create') return { kind: 'create', note };
  if (decision.kind === 'reopen') {
    return { kind: 'update', changes: { state: 'open', note, source: 'recipe' } };
  }
  const changes: Partial<{ note: string | null; source: 'recipe' }> = {};
  if (decision.noteChanged) changes.note = decision.note;
  if (existing?.source === 'pantry') changes.source = 'recipe';
  return Object.keys(changes).length > 0 ? { kind: 'update', changes } : { kind: 'none' };
}

// ---------------------------------------------------------------------------
// Damit kochen (bald Ablaufendes verbrauchen)
// ---------------------------------------------------------------------------

/** Ein Rezept, das bald ablaufende Vorratsartikel verbraucht. */
export type CookWithMatch<R> = R & {
  /** Die bald ablaufenden Artikel, die das Rezept nutzt – früheste MHD zuerst. */
  uses: string[];
};

/**
 * Rezepte, die bald ablaufende Artikel nutzen (Abgleich über den normalisierten Namen, der je
 * Haushalt eindeutig ist; optionale Zutaten zählen mit). Reihenfolge: mehr verbrauchte Artikel
 * zuerst, dann das früheste MHD darunter, dann der Titel. Rezepte ohne Treffer fallen weg.
 */
export function recipesForExpiring<R extends { title: string; ingredientNames: string[] }>(
  recipes: R[],
  expiring: { itemName: string; bestBefore: string | null }[],
): CookWithMatch<R>[] {
  const ordered = [...expiring].sort((a, b) =>
    (a.bestBefore ?? '9999').localeCompare(b.bestBefore ?? '9999'),
  );
  const matches: { match: CookWithMatch<R>; earliest: string }[] = [];
  for (const r of recipes) {
    const names = new Set(r.ingredientNames.map(normalizeItemName));
    const used = ordered.filter((e) => names.has(normalizeItemName(e.itemName)));
    if (used.length === 0) continue;
    matches.push({
      match: { ...r, uses: used.map((e) => e.itemName) },
      earliest: used[0].bestBefore ?? '9999',
    });
  }
  return matches
    .sort(
      (a, b) =>
        b.match.uses.length - a.match.uses.length ||
        a.earliest.localeCompare(b.earliest) ||
        a.match.title.localeCompare(b.match.title, 'de'),
    )
    .map((m) => m.match);
}
