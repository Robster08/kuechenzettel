import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { IconButton, List, Text, useTheme } from 'react-native-paper';

import { deleteRecipe, useRecipe } from '@/db/recipes';
import { de } from '@/lib/de';

/**
 * Ein Rezept lesen: Eckdaten, Zutaten mit Menge, nummerierte Schritte, Notizen. Oben rechts
 * Bearbeiten und Löschen. Wird das Rezept (auch auf dem anderen Gerät) gelöscht, geht es
 * zurück zur Übersicht.
 */
export default function RecipeScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipe, loaded, ingredients, steps } = useRecipe(id);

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

  const muted = { color: theme.colors.onSurfaceVariant };
  const meta = recipe ? de.recipes.meta(recipe.servings, recipe.durationMinutes) : '';

  return (
    <ScrollView style={{ backgroundColor: theme.colors.background }}>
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

      <List.Subheader>{de.recipes.ingredientsTitle.toUpperCase()}</List.Subheader>
      {ingredients.length === 0 ? (
        <Text style={[styles.none, muted]}>{de.recipes.noIngredients}</Text>
      ) : (
        ingredients.map((i) => (
          <List.Item
            key={i.id}
            title={i.name}
            description={i.optional ? de.recipes.optional : undefined}
            style={styles.ingredient}
            right={() =>
              i.quantity ? (
                <Text variant="bodyLarge" style={styles.quantity}>
                  {i.quantity}
                </Text>
              ) : null
            }
          />
        ))
      )}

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
  );
}

const styles = StyleSheet.create({
  headerButtons: { flexDirection: 'row' },
  meta: { paddingHorizontal: 16, paddingTop: 12 },
  none: { paddingHorizontal: 16, paddingBottom: 8 },
  ingredient: { paddingVertical: 2 },
  quantity: { alignSelf: 'center' },
  step: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
  stepNumber: { minWidth: 24 },
  stepText: { flex: 1 },
  notes: { paddingHorizontal: 16 },
  bottom: { height: 32 },
});
