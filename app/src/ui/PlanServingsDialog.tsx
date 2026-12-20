import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Dialog, Portal, Text, useTheme } from 'react-native-paper';

import { de } from '@/lib/de';

import { ServingsStepper } from './ServingsStepper';

type Props = {
  title: string;
  /** Portionen laut Rezept. */
  recipeServings: number;
  /** Bisher geplant; null = wie im Rezept. */
  servings: number | null;
  /** null = wie im Rezept. */
  onConfirm: (servings: number | null) => void;
  onDismiss: () => void;
};

/** Portionen eines Planeintrags (P1): danach rechnet „Fehlendes für die Woche“ die Mengen um. */
export function PlanServingsDialog({
  title,
  recipeServings,
  servings,
  onConfirm,
  onDismiss,
}: Props) {
  const theme = useTheme();
  const [value, setValue] = useState(servings ?? recipeServings);
  const changed = value !== recipeServings;
  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title numberOfLines={2}>{de.plan.servingsTitle(title)}</Dialog.Title>
        <Dialog.Content style={styles.content}>
          <ServingsStepper
            value={value}
            onChange={setValue}
            color={changed ? theme.colors.tertiary : undefined}
          />
          <Text style={{ color: theme.colors.onSurfaceVariant }}>
            {de.plan.servingsInRecipe(recipeServings)}
          </Text>
        </Dialog.Content>
        <Dialog.Actions>
          {changed ? (
            <Button onPress={() => setValue(recipeServings)}>{de.recipes.servingsReset}</Button>
          ) : null}
          <Button onPress={onDismiss}>{de.recipes.cancel}</Button>
          <Button mode="contained" onPress={() => onConfirm(changed ? value : null)}>
            {de.plan.servingsSave}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  content: { alignItems: 'center', gap: 8 },
});
