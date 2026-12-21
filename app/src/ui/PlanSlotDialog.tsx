import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chip, Dialog, Portal, SegmentedButtons, Text, useTheme } from 'react-native-paper';

import { MEALS, type Meal } from '@/domain/mealPlan';
import { de } from '@/lib/de';

import { shortDayLabel } from './planFormat';

type Props = {
  title: string;
  confirmLabel: string;
  /** Wählbare Tage (`JJJJ-MM-TT`), z. B. die nächsten zwei Wochen. */
  days: string[];
  today: Date;
  initialDate: string;
  initialMeal: Meal;
  /** Hinweis, warum die Wahl nicht geht (z. B. Reste vor dem Kochen) – sonst null. */
  problem?: (date: string, meal: Meal) => string | null;
  onConfirm: (date: string, meal: Meal) => void;
  onDismiss: () => void;
};

/** Tag und Mahlzeit wählen – für „Verschieben“ und „Reste einplanen“ im Plan, „Einplanen“ im Rezept. */
export function PlanSlotDialog({
  title,
  confirmLabel,
  days,
  today,
  initialDate,
  initialMeal,
  problem,
  onConfirm,
  onDismiss,
}: Props) {
  const theme = useTheme();
  const [date, setDate] = useState(initialDate);
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const hint = problem?.(date, meal) ?? null;

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Content>
          <SegmentedButtons
            value={meal}
            onValueChange={(value) => setMeal(value as Meal)}
            // Die Standardfarbe für „gewählt“ ist im grauen Dialog kaum zu sehen – daher Akzent + Haken.
            buttons={MEALS.map((m) => ({
              value: m,
              label: de.plan.meals[m],
              showSelectedCheck: true,
              style: m === meal ? { backgroundColor: theme.colors.primaryContainer } : undefined,
            }))}
          />
          {hint ? <Text style={[styles.hint, { color: theme.colors.error }]}>{hint}</Text> : null}
        </Dialog.Content>
        <Dialog.ScrollArea style={styles.area}>
          <ScrollView>
            <View style={styles.chips}>
              {days.map((d) => (
                <Chip
                  key={d}
                  selected={d === date}
                  style={
                    d === date ? { backgroundColor: theme.colors.primaryContainer } : undefined
                  }
                  onPress={() => setDate(d)}
                >
                  {shortDayLabel(d, today)}
                </Chip>
              ))}
            </View>
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{de.plan.cancel}</Button>
          <Button mode="contained" disabled={hint !== null} onPress={() => onConfirm(date, meal)}>
            {confirmLabel}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  area: { maxHeight: 280, paddingHorizontal: 16 },
  hint: { paddingTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 12 },
});
