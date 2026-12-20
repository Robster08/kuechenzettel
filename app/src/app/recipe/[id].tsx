import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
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
import { toIsoDate } from '@/domain/pantry';
import type { PantryStatus } from '@/domain/shopping';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { CookedDialog } from '@/ui/CookedDialog';
import { pantryStatusColors } from '@/ui/PantryStatusChip';
import { shortDayLabel } from '@/ui/planFormat';
import { PlanSlotDialog } from '@/ui/PlanSlotDialog';
import { RecipeToListDialog } from '@/ui/RecipeToListDialog';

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
 */
export default function RecipeScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipe, loaded, ingredients, steps } = useRecipe(id);
  const { session } = useAuth();
  const { household } = useHousehold();
  const [sheet, setSheet] = useState<'toList' | 'cooked' | 'schedule' | null>(null);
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
    const count = addIngredientsToList(actor, id, ingredientIds);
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
    addPlanEntry(actor, date, meal, { recipeId: id });
    setNotice({
      text: de.plan.scheduled(shortDayLabel(date, new Date(), meal)),
      action: { label: de.plan.showPlan, onPress: () => router.navigate('/plan') },
    });
  }

  const muted = { color: theme.colors.onSurfaceVariant };
  const meta = recipe ? de.recipes.meta(recipe.servings, recipe.durationMinutes) : '';
  const rows = ingredients.map((i) => ({
    ...i,
    availability: ingredientAvailability(i.trackInPantry, i.pantryStatus),
  }));
  const counts = countAvailability(rows);
  const cookable = cookableIngredients(rows);
  const summaryColor = pantryStatusColors(
    counts.missing === 0 ? 'available' : 'low',
    theme.dark,
  ).fg;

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
        {meta ? (
          <Text variant="bodyLarge" style={[styles.meta, muted]}>
            {meta}
          </Text>
        ) : null}
        {counts.available + counts.missing > 0 ? (
          <Text variant="titleSmall" style={[styles.availability, { color: summaryColor }]}>
            {de.recipes.availability(counts.available, counts.missing)}
          </Text>
        ) : null}

        <List.Subheader>{de.recipes.ingredientsTitle.toUpperCase()}</List.Subheader>
        {rows.length === 0 ? (
          <Text style={[styles.none, muted]}>{de.recipes.noIngredients}</Text>
        ) : (
          rows.map((i) => {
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
                    <Text variant="bodyLarge" style={styles.quantity}>
                      {i.quantity}
                    </Text>
                  ) : null
                }
              />
            );
          })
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

        <List.Subheader>{de.recipes.stepsTitle.toUpperCase()}</List.Subheader>
        {steps.length === 0 ? (
          <Text style={[styles.none, muted]}>{de.recipes.noSteps}</Text>
        ) : (
          steps.map((s, index) => (
            <View key={s.id} style={styles.step}>
              <Text
                variant="titleMedium"
                style={[styles.stepNumber, { color: theme.colors.primary }]}
              >
                {index + 1}.
              </Text>
              <Text variant="bodyLarge" style={styles.stepText}>
                {s.text}
              </Text>
            </View>
          ))
        )}

        {recipe?.notes ? (
          <>
            <List.Subheader>{de.recipes.notesTitle.toUpperCase()}</List.Subheader>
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
  availability: { paddingHorizontal: 16, paddingTop: 4 },
  none: { paddingHorizontal: 16, paddingBottom: 8 },
  ingredient: { paddingVertical: 2 },
  quantity: { alignSelf: 'center' },
  step: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
  stepNumber: { minWidth: 24 },
  stepText: { flex: 1 },
  notes: { paddingHorizontal: 16 },
  bottom: { height: 32 },
});
