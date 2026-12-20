import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chip, Dialog, Portal, SegmentedButtons, useTheme } from 'react-native-paper';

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
  onConfirm: (date: string, meal: Meal) => void;
  onDismiss: () => void;
};

/** Tag und Mahlzeit wählen – für „Verschieben“ im Plan und „Einplanen“ in der Rezeptansicht. */
export function PlanSlotDialog({
  title,
  confirmLabel,
  days,
  today,
  initialDate,
  initialMeal,
  onConfirm,
  onDismiss,
}: Props) {
  const theme = useTheme();
  const [date, setDate] = useState(initialDate);
  const [meal, setMeal] = useState<Meal>(initialMeal);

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
              style: m === meal ? { backgroundColor: theme.colors.tertiaryContainer } : undefined,
            }))}
          />
        </Dialog.Content>
        <Dialog.ScrollArea style={styles.area}>
          <ScrollView>
            <View style={styles.chips}>
              {days.map((d) => (
                <Chip
                  key={d}
                  selected={d === date}
                  style={
                    d === date ? { backgroundColor: theme.colors.tertiaryContainer } : undefined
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
          <Button onPress={() => onConfirm(date, meal)}>{confirmLabel}</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  area: { maxHeight: 280, paddingHorizontal: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 12 },
});
