import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Button, HelperText, Icon, Snackbar, Text, TextInput, useTheme } from 'react-native-paper';

import { addPlanEntry } from '@/db/mealPlan';
import { useItemStock } from '@/db/pantry';
import { useHouseholdProfile } from '@/db/profile';
import { saveRecipe } from '@/db/recipes';
import { useSearchableItemsLoaded } from '@/db/shopping';
import { planDays, type Meal } from '@/domain/mealPlan';
import { toIsoDate } from '@/domain/pantry';
import { countProfileAnswers } from '@/domain/profile';
import {
  missingIngredients,
  SUGGEST_WISH_MAX,
  type RecipeSuggestion,
} from '@/domain/recipeSuggest';
import type { RecipeDraft } from '@/domain/recipes';
import { draftFromParsed } from '@/domain/recipeText';
import { SuggestError, suggestRecipesWithAi, type SuggestErrorKind } from '@/lib/ai';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { setPendingRecipe } from '@/lib/pendingRecipe';
import { pantryStatusColors } from '@/ui/PantryStatusChip';
import { shortDayLabel } from '@/ui/planFormat';
import { PlanSlotDialog } from '@/ui/PlanSlotDialog';

/**
 * „Was koche ich?“ (V3, K2): drei Vorschläge der KI aus Vorrat und Haushaltsprofil. Gespeichert
 * wird erst nach Bestätigung – „Übernehmen“ öffnet das Rezeptformular vorausgefüllt, „Einplanen“
 * speichert das Rezept und trägt es an einem gewählten Tag ein. Ohne Netz bleibt „Damit kochen“
 * im Vorrat (eigene Rezepte).
 */
export default function SuggestScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { household } = useHousehold();
  const householdId = household?.id ?? '';
  const { catalog } = useSearchableItemsLoaded(householdId);
  const stock = useItemStock(householdId);
  const profile = useHouseholdProfile(householdId);

  const [wish, setWish] = useState('');
  const [suggestions, setSuggestions] = useState<RecipeSuggestion[]>([]);
  /** Alle bisher gezeigten Titel – „Andere Vorschläge“ soll sie nicht wiederholen. */
  const [shown, setShown] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SuggestErrorKind | null>(null);
  const [planning, setPlanning] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Schon gespeicherte Vorschläge (Index → Rezept-Id): nochmal Einplanen legt kein zweites an. */
  const [savedIds, setSavedIds] = useState<Record<number, string>>({});

  // Zutaten den Katalogartikeln zuordnen – für „Fehlt“ und zum Speichern.
  const drafts = useMemo(
    () => suggestions.map((s) => draftFromParsed(s.recipe, catalog)),
    [suggestions, catalog],
  );

  async function fetchSuggestions() {
    if (!householdId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await suggestRecipesWithAi({
        householdId,
        today: toIsoDate(new Date()),
        wish: wish.trim() || null,
        exclude: shown,
      });
      setSuggestions(result);
      setSavedIds({});
      setShown((titles) => [...titles, ...result.map((s) => s.recipe.title)].slice(-12));
    } catch (e) {
      console.warn('Vorschläge fehlgeschlagen', e);
      setError(e instanceof SuggestError ? e.kind : 'failed');
    } finally {
      setBusy(false);
    }
  }

  function take(index: number) {
    const saved = savedIds[index];
    if (saved) {
      router.push({ pathname: '/recipe/[id]', params: { id: saved } });
      return;
    }
    setPendingRecipe(suggestions[index].recipe);
    router.push('/recipe-form');
  }

  function plan(date: string, meal: Meal) {
    const index = planning;
    setPlanning(null);
    if (index === null || !householdId || !session) return;
    const recipeId = savedIds[index] ?? saveRecipe(householdId, null, drafts[index]);
    setSavedIds((ids) => ({ ...ids, [index]: recipeId }));
    addPlanEntry({ householdId, userId: session.user.id }, date, meal, { recipeId });
    setNotice(de.suggest.planned(shortDayLabel(date, new Date(), meal)));
  }

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          {de.suggest.intro}
        </Text>
        {countProfileAnswers(profile) === 0 ? (
          <View style={styles.hint}>
            <Text
              variant="bodyMedium"
              style={[styles.flex, { color: theme.colors.onSurfaceVariant }]}
            >
              {de.suggest.profileHint}
            </Text>
            <Button compact onPress={() => router.push('/profile')}>
              {de.suggest.profileLink}
            </Button>
          </View>
        ) : null}

        <TextInput
          mode="outlined"
          label={de.suggest.wish}
          placeholder={de.suggest.wishPlaceholder}
          value={wish}
          onChangeText={setWish}
          maxLength={SUGGEST_WISH_MAX}
          returnKeyType="search"
          onSubmitEditing={fetchSuggestions}
        />
        <Button
          mode="contained"
          icon="creation"
          onPress={fetchSuggestions}
          disabled={busy || !householdId}
        >
          {suggestions.length > 0 ? de.suggest.more : de.suggest.fetch}
        </Button>

        {busy ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.primary} />
            <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
              {de.suggest.loading}
            </Text>
          </View>
        ) : null}

        {error ? (
          <View>
            <HelperText type="error" padding="none">
              {de.suggest.errors[error]}
            </HelperText>
            <HelperText type="info" padding="none">
              {de.suggest.withoutAi}
            </HelperText>
          </View>
        ) : null}

        {!busy
          ? suggestions.map((s, index) => (
              <SuggestionCard
                key={`${s.recipe.title}-${index}`}
                suggestion={s}
                draft={drafts[index]}
                missing={drafts[index] ? missingIngredients(drafts[index].ingredients, stock) : []}
                onTake={() => take(index)}
                onPlan={() => setPlanning(index)}
              />
            ))
          : null}
      </ScrollView>

      {planning !== null && suggestions[planning] ? (
        <PlanSlotDialog
          title={de.plan.scheduleTitle(suggestions[planning].recipe.title)}
          confirmLabel={de.plan.schedule}
          days={[...planDays(new Date(), 0), ...planDays(new Date(), 1)]}
          today={new Date()}
          initialDate={toIsoDate(new Date())}
          initialMeal="dinner"
          onConfirm={plan}
          onDismiss={() => setPlanning(null)}
        />
      ) : null}

      <Snackbar
        visible={notice !== null}
        onDismiss={() => setNotice(null)}
        action={{ label: de.plan.showPlan, onPress: () => router.navigate('/plan') }}
      >
        {notice ?? ''}
      </Snackbar>
    </View>
  );
}

/** Ein Vorschlag: Titel, Begründung, was fehlt; aufklappbar mit Zutaten und Schritten. */
function SuggestionCard({
  suggestion,
  draft,
  missing,
  onTake,
  onPlan,
}: {
  suggestion: RecipeSuggestion;
  draft: RecipeDraft | undefined;
  missing: string[];
  onTake: () => void;
  onPlan: () => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const { recipe, reason } = suggestion;
  const colors = pantryStatusColors(missing.length === 0 ? 'available' : 'low', theme.dark);
  const meta = de.recipes.meta(
    recipe.servings ? Number(recipe.servings) : null,
    recipe.duration ? Number(recipe.duration) : null,
    recipe.ingredients.length,
  );
  const muted = { color: theme.colors.onSurfaceVariant };

  return (
    <View style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]}>
      <Text variant="titleMedium" style={styles.title}>
        {recipe.title}
      </Text>
      {reason ? <Text variant="bodyMedium">{reason}</Text> : null}
      <Text variant="bodySmall" style={muted}>
        {meta}
      </Text>
      <View style={[styles.badge, { backgroundColor: colors.bg }]}>
        <Icon
          source={missing.length === 0 ? 'check-circle-outline' : 'alert-circle-outline'}
          size={14}
          color={colors.fg}
        />
        <Text variant="labelMedium" style={[styles.badgeText, { color: colors.fg }]}>
          {missing.length === 0 ? de.suggest.allThere : de.suggest.missing(missing)}
        </Text>
      </View>

      {open ? (
        <View style={styles.details}>
          {(draft?.ingredients ?? []).map((i) => (
            <Text key={i.key} variant="bodyMedium">
              {'• '}
              {de.suggest.ingredient(i.name, i.quantity)}
              {i.optional ? ` ${de.suggest.optional}` : ''}
            </Text>
          ))}
          {recipe.steps.map((step, index) => (
            <Text key={index} variant="bodyMedium" style={styles.step}>
              {`${index + 1}. ${step}`}
            </Text>
          ))}
          {recipe.notes ? (
            <Text variant="bodySmall" style={muted}>
              {recipe.notes}
            </Text>
          ) : null}
        </View>
      ) : null}

      <Button
        compact
        style={styles.toggle}
        icon={open ? 'chevron-up' : 'chevron-down'}
        onPress={() => setOpen(!open)}
      >
        {open ? de.suggest.hideDetails : de.suggest.details}
      </Button>
      <View style={styles.actions}>
        <Button mode="outlined" onPress={onTake}>
          {de.suggest.take}
        </Button>
        <Button mode="contained-tonal" icon="calendar-plus" onPress={onPlan} disabled={!draft}>
          {de.suggest.plan}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  card: { borderRadius: 16, padding: 16, gap: 6 },
  title: { fontWeight: '700' },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { fontWeight: '600', flexShrink: 1 },
  details: { gap: 4, paddingTop: 6 },
  step: { paddingTop: 2 },
  toggle: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
});
