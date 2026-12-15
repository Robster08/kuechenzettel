import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chip, Dialog, Portal, Text, useTheme } from 'react-native-paper';

import { cookedStatusChanges, type CookedChoice } from '@/domain/recipes';
import type { PantryStatus } from '@/domain/shopping';
import { de } from '@/lib/de';

import { pantryStatusColors } from './PantryStatusChip';

export type CookedIngredient = {
  pantryItemId: string;
  name: string;
  availability: PantryStatus;
};

type Props = {
  ingredients: CookedIngredient[];
  onConfirm: (changes: { pantryItemId: string; status: CookedChoice }[]) => void;
  onDismiss: () => void;
};

const CHOICES: CookedChoice[] = ['low', 'empty'];

/**
 * Blatt „Gekocht“ (D4): je Zutat aus dem Vorrat „knapp“ oder „leer“ wählen; nichts ist
 * vorausgewählt, erneutes Tippen hebt die Wahl auf. Bestätigt werden nur echte Änderungen.
 */
export function CookedDialog({ ingredients, onConfirm, onDismiss }: Props) {
  const theme = useTheme();
  const [choices, setChoices] = useState<Record<string, CookedChoice | undefined>>({});
  const changes = cookedStatusChanges(ingredients, choices);

  function choose(pantryItemId: string, choice: CookedChoice) {
    setChoices((before) => ({
      ...before,
      [pantryItemId]: before[pantryItemId] === choice ? undefined : choice,
    }));
  }

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>{de.recipes.cookedTitle}</Dialog.Title>
        <Dialog.Content>
          <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {de.recipes.cookedHint}
          </Text>
        </Dialog.Content>
        <Dialog.ScrollArea style={styles.area}>
          <ScrollView contentContainerStyle={styles.content}>
            {ingredients.map((i) => (
              <View key={i.pantryItemId} style={styles.row}>
                <View style={styles.name}>
                  <Text variant="bodyLarge">{i.name}</Text>
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {de.pantryStatus[i.availability]}
                  </Text>
                </View>
                {CHOICES.map((choice) => {
                  const selected = choices[i.pantryItemId] === choice;
                  const colors = pantryStatusColors(choice, theme.dark);
                  return (
                    <Chip
                      key={choice}
                      compact
                      selected={selected}
                      mode={selected ? 'flat' : 'outlined'}
                      style={selected ? { backgroundColor: colors.bg } : undefined}
                      textStyle={selected ? { color: colors.fg } : undefined}
                      onPress={() => choose(i.pantryItemId, choice)}
                    >
                      {de.pantryStatus[choice]}
                    </Chip>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{de.recipes.cancel}</Button>
          <Button mode="contained" onPress={() => onConfirm(changes)}>
            {de.recipes.cookedSave(changes.length)}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  area: { paddingHorizontal: 0, maxHeight: 400 },
  content: { paddingHorizontal: 24, paddingVertical: 8, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1 },
});
