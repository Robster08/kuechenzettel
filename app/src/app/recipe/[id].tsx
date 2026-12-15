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

import { addIngredientsToList, deleteRecipe, useRecipe } from '@/db/recipes';
import {
  countAvailability,
  ingredientAvailability,
  isMissing,
  type IngredientAvailability,
} from '@/domain/recipes';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { pantryStatusColors } from '@/ui/PantryStatusChip';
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
 */
export default function RecipeScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipe, loaded, ingredients, steps } = useRecipe(id);
  const { session } = useAuth();
  const { household } = useHousehold();
  const [choosing, setChoosing] = useState(false);
  const [added, setAdded] = useState<number | null>(null);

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

  function addToList(ingredientIds: string[]) {
    setChoosing(false);
    if (!household || !session) return;
    const actor = { householdId: household.id, userId: session.user.id };
    setAdded(addIngredientsToList(actor, id, ingredientIds));
  }

  const muted = { color: theme.colors.onSurfaceVariant };
  const meta = recipe ? de.recipes.meta(recipe.servings, recipe.durationMinutes) : '';
  const rows = ingredients.map((i) => ({
    ...i,
    availability: ingredientAvailability(i.trackInPantry, i.pantryStatus),
  }));
  const counts = countAvailability(rows);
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
            onPress={() => setChoosing(true)}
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
        <View style={styles.bottom} />
      </ScrollView>

      {choosing ? (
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
          onDismiss={() => setChoosing(false)}
        />
      ) : null}

      <Snackbar
        visible={added !== null}
        onDismiss={() => setAdded(null)}
        duration={5000}
        action={{ label: de.recipes.showList, onPress: () => router.navigate('/') }}
      >
        {added !== null ? de.recipes.addedToList(added) : ''}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerButtons: { flexDirection: 'row' },
  toList: { alignSelf: 'flex-start', marginHorizontal: 16, marginTop: 8 },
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
