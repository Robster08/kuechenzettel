import { StyleSheet, View } from 'react-native';
import { IconButton, Text } from 'react-native-paper';

import { clampServings, SERVINGS_MAX, SERVINGS_MIN } from '@/domain/servings';
import { de } from '@/lib/de';

type Props = {
  value: number;
  onChange: (value: number) => void;
  /** Farbe der Zahl, z. B. hervorgehoben, wenn sie vom Rezept abweicht. */
  color?: string;
};

/** Regler „− 6 Portionen +“ (P1): Mengen werden auf diese Zahl umgerechnet. */
export function ServingsStepper({ value, onChange, color }: Props) {
  return (
    <View style={styles.row}>
      <IconButton
        icon="minus"
        mode="outlined"
        size={18}
        accessibilityLabel={de.recipes.servingsLess}
        disabled={value <= SERVINGS_MIN}
        onPress={() => onChange(clampServings(value - 1))}
      />
      <Text variant="titleMedium" style={[styles.value, color ? { color } : null]}>
        {de.recipes.servingsCount(value)}
      </Text>
      <IconButton
        icon="plus"
        mode="outlined"
        size={18}
        accessibilityLabel={de.recipes.servingsMore}
        disabled={value >= SERVINGS_MAX}
        onPress={() => onChange(clampServings(value + 1))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  value: { minWidth: 112, textAlign: 'center' },
});
