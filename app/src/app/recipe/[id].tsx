import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
  Icon,
  IconButton,
  List,
  Snackbar,
  Text,
  useTheme,
  type MD3Theme,
} from 'react-native-paper';

import { addPlanEntry } from '@/db/mealPlan';
import { changePantryStatuses, undoPantryChanges } from '@/db/pantry';
import { addIngredientsToList, deleteRecipe, useRecipe } from '@/db/recipes';
import {
  cookableIngredients,
  countAvailability,
  ingredientAvailability,
  isMissing,
  type IngredientAvailability,
} from '@/domain/recipes';
import { planDays, type Meal } from '@/domain/mealPlan';
import { cleanCategories } from '@/domain/recipeCategories';
import { toIsoDate } from '@/domain/pantry';
import { clampServings, scaleQuantity, servingsFactor } from '@/domain/servings';
import type { PantryStatus } from '@/domain/shopping';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { CookedDialog } from '@/ui/CookedDialog';
import { pantryStatusColors } from '@/ui/PantryStatusChip';
import { shortDayLabel } from '@/ui/planFormat';
import { PlanSlotDialog } from '@/ui/PlanSlotDialog';
import { RecipeToListDialog } from '@/ui/RecipeToListDialog';
import { ServingsStepper } from '@/ui/ServingsStepper';

/** Symbol und Farbe je Vorratsstatus einer Zutat (Ampel wie im Vorrat). */
function availabilityLook(a: IngredientAvailability, theme: MD3Theme) {
  switch (a) {
    case 'available':
      return { icon: 'check-circle', color: pantryStatusColors('available', theme.dark).fg };
    case 'low':
      return { icon: 'alert-circle', color: pantryStatusColors('low', theme.dark).fg };
    case 'empty':
      return { icon: 'close-circle', color: pantryStatusColors('empty', theme.dark).fg };
    case 'unknown':
      return { icon: 'help-circle-outline', color: theme.colors.onSurfaceVariant };
    case 'untracked':
      return { icon: 'minus-circle-outline', color: theme.colors.outline };
  }
}

/**
 * Ein Rezept lesen: Eckdaten, darunter „Alles da“ bzw. „3 fehlen · 5 da“ (D2); Zutaten mit Menge
 * und Vorratsstatus (Ampel wie im Vorrat), nummerierte Schritte, Notizen. Oben rechts Bearbeiten
 * und Löschen. Wird das Rezept (auch auf dem anderen Gerät) gelöscht, geht es zurück zur Übersicht.
 * Unter den Zutaten „Fehlende auf die Liste“ (D3): Auswahlblatt, danach Hinweis mit „Anzeigen“.
 * Am Ende „Gekocht“ (D4): fragt, was jetzt knapp/leer ist; mit Rückgängig.
 * Hat das Rezept Portionen, rechnet ein Regler die Mengen um (P1) – nur für diese Ansicht, die
 * Liste und das Einplanen; das Rezept selbst bleibt unverändert. Aus dem Plan kommt die dort
 * geplante Portionszahl mit (`servings`).
 */
export default function RecipeScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id: string; servings?: string }>();
  const id = params.id;
  const { recipe, loaded, ingredients, steps } = useRecipe(id);
  const { session } = useAuth();
  const { household } = useHousehold();
  const [sheet, setSheet] = useState<'toList' | 'cooked' | 'schedule' | null>(null);
  // Gewählte Portionen; null = wie im Rezept.
  const [servings, setServings] = useState<number | null>(() =>
    params.servings && Number(params.servings) > 0 ? clampServings(Number(params.servings)) : null,
  );
  // Hinweis unten mit einer Aktion („Anzeigen“ bzw. „Rückgängig“).
  const [notice, setNotice] = useState<{
    text: string;
    action: { label: string; onPress: () => void };
  } | null>(null);

  useEffect(() => {
    if (loaded && !recipe && router.canGoBack()) router.back();
  }, [loaded, recipe]);

  function confirmDelete() {
    if (!recipe) return;
    Alert.alert(de.recipes.deleteTitle(recipe.title), de.recipes.deleteText, [
      { text: de.recipes.cancel, style: 'cancel' },
      { text: de.recipes.delete, style: 'destructive', onPress: () => deleteRecipe(recipe.id) },
    ]);
  }

  const actor =
    household && session ? { householdId: household.id, userId: session.user.id } : null;

  function addToList(ingredientIds: string[]) {
    setSheet(null);
    if (!actor) return;
    const count = addIngredientsToList(actor, id, ingredientIds, factor);
    setNotice({
      text: de.recipes.addedToList(count),
      action: { label: de.recipes.showList, onPress: () => router.navigate('/') },
    });
  }

  function saveCooked(changes: { pantryItemId: string; status: PantryStatus }[]) {
    setSheet(null);
    if (!actor || changes.length === 0) return;
    const done = changePantryStatuses(actor, changes);
    setNotice({
      text: de.recipes.cookedDone(done.length),
      action: { label: de.recipes.undo, onPress: () => undoPantryChanges(done) },
    });
  }

  function schedule(date: string, meal: Meal) {
    setSheet(null);
    if (!actor) return;
    addPlanEntry(actor, date, meal, { recipeId: id }, null, scaled ? wanted : null);
    setNotice({
      text: de.plan.scheduled(shortDayLabel(date, new Date(), meal)),
      action: { label: de.plan.showPlan, onPress: () => router.navigate('/plan') },
    });
  }

  const muted = { color: theme.colors.onSurfaceVariant };
  const recipeServings = recipe?.servings ?? null;
  const wanted = servings ?? recipeServings;
  const scaled = recipeServings !== null && wanted !== recipeServings;
  const factor = servingsFactor(recipeServings, wanted);
  // Mit Regler zeigt die Kopfzeile nur noch die Zeit, die Portionen stehen im Regler.
  const meta = recipe ? de.recipes.meta(null, recipe.durationMinutes) : '';
  const categories = cleanCategories(recipe?.tags);
  const rows = ingredients.map((i) => ({
    ...i,
    quantity: scaleQuantity(i.quantity, factor),
    availability: ingredientAvailability(i.trackInPantry, i.pantryStatus),
  }));
  const counts = countAvailability(rows);
  const cookable = cookableIngredients(rows);
  const summaryColors = pantryStatusColors(counts.missing === 0 ? 'available' : 'low', theme.dark);

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScrollView>
        <Stack.Screen
          options={{
            title: recipe?.title ?? '',
            headerRight: () => (
              <View style={styles.headerButtons}>
                <IconButton
                  icon="calendar-plus"
                  accessibilityLabel={de.plan.schedule}
                  onPress={() => setSheet('schedule')}
                />
                <IconButton
                  icon="pencil-outline"
                  accessibilityLabel={de.recipes.edit}
                  onPress={() => router.push({ pathname: '/recipe-form', params: { id } })}
                />
                <IconButton
                  icon="delete-outline"
                  accessibilityLabel={de.recipes.delete}
                  onPress={confirmDelete}
                />
              </View>
            ),
          }}
        />
        {wanted !== null ? (
          <View style={styles.servings}>
            <ServingsStepper
              value={wanted}
              onChange={setServings}
              color={scaled ? theme.colors.primary : undefined}
            />
            {scaled && recipeServings !== null ? (
              <Button compact onPress={() => setServings(null)}>
                {de.recipes.servingsReset}
              </Button>
            ) : null}
          </View>
        ) : null}
        {meta ? (
          <Text variant="bodyLarge" style={[styles.meta, muted]}>
            {meta}
          </Text>
        ) : null}
        {categories.length > 0 ? (
          <View style={styles.categories}>
            {categories.map((c) => (
              <View
                key={c}
                style={[styles.category, { backgroundColor: theme.colors.secondaryContainer }]}
              >
                <Text variant="labelMedium" style={{ color: theme.colors.onSecondaryContainer }}>
                  {de.recipes.categories[c]}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {scaled && recipeServings !== null ? (
          <Text variant="bodySmall" style={[styles.scaledHint, { color: theme.colors.primary }]}>
            {de.recipes.servingsScaled(recipeServings)}
          </Text>
        ) : null}
        {counts.available + counts.missing > 0 ? (
          <View style={[styles.availability, { backgroundColor: summaryColors.bg }]}>
            <Icon
              source={counts.missing === 0 ? 'check-circle-outline' : 'alert-circle-outline'}
              size={16}
              color={summaryColors.fg}
            />
            <Text variant="labelLarge" style={[styles.bold, { color: summaryColors.fg }]}>
              {de.recipes.availability(counts.available, counts.missing)}
            </Text>
          </View>
        ) : null}

        <Text variant="titleSmall" accessibilityRole="header" style={styles.section}>
          {de.recipes.ingredientsTitle}
        </Text>
        {rows.length === 0 ? (
          <Text style={[styles.none, muted]}>{de.recipes.noIngredients}</Text>
        ) : (
          <View style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]}>
            {rows.map((i) => {
              const look = availabilityLook(i.availability, theme);
              // Unter dem Namen: „optional“ und, falls die Zutat fehlt, warum („leer“, „knapp“ …).
              const description = [
                i.optional ? de.recipes.optional : null,
                isMissing(i.availability) ? de.recipes.ingredientStatus[i.availability] : null,
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <List.Item
                  key={i.id}
                  title={i.name}
                  description={description || undefined}
                  style={styles.ingredient}
                  accessibilityLabel={`${i.name}, ${de.recipes.ingredientStatus[i.availability]}`}
                  left={(props) => <List.Icon {...props} icon={look.icon} color={look.color} />}
                  right={() =>
                    i.quantity ? (
                      <Text
                        variant="bodyLarge"
                        style={[styles.quantity, scaled ? { color: theme.colors.primary } : null]}
                      >
                        {i.quantity}
                      </Text>
                    ) : null
                  }
                />
              );
            })}
          </View>
        )}
        {rows.length > 0 ? (
          <Button
            mode="contained-tonal"
            icon="cart-plus"
            style={styles.toList}
            onPress={() => setSheet('toList')}
          >
            {de.recipes.toList}
          </Button>
        ) : null}

        <Text variant="titleSmall" accessibilityRole="header" style={styles.section}>
          {de.recipes.stepsTitle}
        </Text>
        {steps.length === 0 ? (
          <Text style={[styles.none, muted]}>{de.recipes.noSteps}</Text>
        ) : (
          steps.map((s, index) => (
            <View key={s.id} style={styles.step}>
              <View style={[styles.stepNumber, { backgroundColor: theme.colors.primaryContainer }]}>
                <Text
                  variant="labelLarge"
                  style={[styles.bold, { color: theme.colors.onPrimaryContainer }]}
                >
                  {index + 1}
                </Text>
              </View>
              <Text variant="bodyLarge" style={styles.stepText}>
                {s.text}
              </Text>
            </View>
          ))
        )}

        {recipe?.notes ? (
          <>
            <Text variant="titleSmall" accessibilityRole="header" style={styles.section}>
              {de.recipes.notesTitle}
            </Text>
            <Text variant="bodyLarge" style={styles.notes}>
              {recipe.notes}
            </Text>
          </>
        ) : null}
        {cookable.length > 0 ? (
          <Button
            mode="contained-tonal"
            icon="chef-hat"
            style={styles.cooked}
            onPress={() => setSheet('cooked')}
          >
            {de.recipes.cooked}
          </Button>
        ) : null}
        <View style={styles.bottom} />
      </ScrollView>

      {sheet === 'cooked' ? (
        <CookedDialog
          ingredients={cookable.map((i) => ({
            pantryItemId: i.pantryItemId,
            name: i.name,
            availability: i.availability,
          }))}
          onConfirm={saveCooked}
          onDismiss={() => setSheet(null)}
        />
      ) : null}

      {sheet === 'schedule' && recipe ? (
        <PlanSlotDialog
          title={de.plan.scheduleTitle(recipe.title)}
          confirmLabel={de.plan.schedule}
          days={[...planDays(new Date(), 0), ...planDays(new Date(), 1)]}
          today={new Date()}
          initialDate={toIsoDate(new Date())}
          initialMeal="dinner"
          onConfirm={schedule}
          onDismiss={() => setSheet(null)}
        />
      ) : null}

      {sheet === 'toList' ? (
        <RecipeToListDialog
          ingredients={rows.map((i) => ({
            id: i.id,
            name: i.name,
            quantity: i.quantity,
            optional: i.optional,
            availability: i.availability,
            onList: i.shoppingItemId !== null,
          }))}
          onConfirm={addToList}
          onDismiss={() => setSheet(null)}
        />
      ) : null}

      <Snackbar
        visible={notice !== null}
        onDismiss={() => setNotice(null)}
        duration={5000}
        action={notice?.action}
      >
        {notice?.text ?? ''}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerButtons: { flexDirection: 'row' },
  toList: { alignSelf: 'flex-start', marginHorizontal: 16, marginTop: 8 },
  cooked: { alignSelf: 'flex-start', marginHorizontal: 16, marginTop: 24 },
  meta: { paddingHorizontal: 16, paddingTop: 12 },
  categories: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  category: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  servings: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 8 },
  scaledHint: { paddingHorizontal: 16, paddingTop: 4 },
  availability: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  bold: { fontWeight: '700' },
  section: { fontWeight: '700', paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8 },
  card: { marginHorizontal: 16, borderRadius: 16, overflow: 'hidden', paddingVertical: 4 },
  none: { paddingHorizontal: 16, paddingBottom: 8 },
  ingredient: { paddingVertical: 2 },
  quantity: { alignSelf: 'center' },
  step: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { flex: 1 },
  notes: { paddingHorizontal: 16 },
  bottom: { height: 32 },
});
