import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, Dialog, List, Portal, Text, TextInput, useTheme } from 'react-native-paper';

import { cleanFreeText, FREE_TEXT_MAX } from '@/domain/mealPlan';
import { filterRecipes } from '@/domain/recipes';
import { de } from '@/lib/de';

export type PlanRecipe = {
  id: string;
  title: string;
  ingredientNames: string[];
  ingredientCount: number;
  missing: number;
};

type Props = {
  title: string;
  recipes: PlanRecipe[];
  onRecipe: (recipeId: string) => void;
  onFreeText: (text: string) => void;
  onDismiss: () => void;
};

/**
 * Eintragen für eine Mahlzeit (P1): ein Feld für beides – tippen filtert die Rezepte (Titel oder
 * Zutat), Antippen trägt das Rezept ein; „„…“ eintragen“ speichert den Text als Freitext.
 */
export function PlanAddDialog({ title, recipes, onRecipe, onFreeText, onDismiss }: Props) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const matches = useMemo(() => filterRecipes(recipes, query), [recipes, query]);
  const freeText = cleanFreeText(query);
  const muted = { color: theme.colors.onSurfaceVariant };

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Content>
          <TextInput
            mode="outlined"
            autoFocus
            placeholder={de.plan.searchPlaceholder}
            value={query}
            maxLength={FREE_TEXT_MAX}
            onChangeText={setQuery}
            onSubmitEditing={() => {
              if (freeText) onFreeText(freeText);
            }}
            returnKeyType="done"
          />
          {freeText ? (
            <Button
              mode="contained-tonal"
              icon="text"
              style={styles.freeText}
              onPress={() => onFreeText(freeText)}
            >
              {de.plan.addFreeText(freeText)}
            </Button>
          ) : null}
        </Dialog.Content>
        <Dialog.ScrollArea style={styles.area}>
          <ScrollView keyboardShouldPersistTaps="handled">
            {matches.length === 0 ? (
              <Text style={[styles.empty, muted]}>
                {recipes.length === 0 ? de.plan.noRecipes : de.plan.noMatches}
              </Text>
            ) : (
              matches.map((r) => (
                <List.Item
                  key={r.id}
                  title={r.title}
                  description={
                    r.ingredientCount === 0
                      ? undefined
                      : r.missing === 0
                        ? de.recipes.allThere
                        : de.recipes.missingCount(r.missing)
                  }
                  left={(props) => <List.Icon {...props} icon="silverware-fork-knife" />}
                  onPress={() => onRecipe(r.id)}
                />
              ))
            )}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{de.plan.cancel}</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  area: { maxHeight: 320, paddingHorizontal: 0 },
  freeText: { alignSelf: 'flex-start', marginTop: 12 },
  empty: { padding: 24 },
});
