import { StyleSheet } from 'react-native';
import { Chip, useTheme } from 'react-native-paper';

import type { PantryStatus } from '@/domain/shopping';
import { de } from '@/lib/de';

/**
 * Ampelfarben je Status (C1: da = grün, knapp = gelb, leer = rot), hell und dunkel. „da“ ist
 * kühler als das Markengrün, damit Status und Knöpfe nicht verwechselt werden (redesign.md, E6).
 */
export const STATUS_COLORS: Record<
  'light' | 'dark',
  Record<PantryStatus, { bg: string; fg: string }>
> = {
  light: {
    available: { bg: '#D2ECE6', fg: '#1D5C50' },
    low: { bg: '#FBE7B8', fg: '#6E4A00' },
    empty: { bg: '#F9DEDC', fg: '#8C1D18' },
  },
  dark: {
    available: { bg: '#1D3A35', fg: '#9FDCCD' },
    low: { bg: '#3D3115', fg: '#F2C46B' },
    empty: { bg: '#4A1D1A', fg: '#F2B8B5' },
  },
};

/** Farben eines Status für das aktuelle Theme (auch für den „da“-Hinweis in der Liste). */
export function pantryStatusColors(status: PantryStatus, dark: boolean) {
  return STATUS_COLORS[dark ? 'dark' : 'light'][status];
}

/** Status als Farbchip; ein Tipp schaltet weiter (da → knapp → leer → da). */
export function PantryStatusChip({
  status,
  onPress,
}: {
  status: PantryStatus;
  onPress: () => void;
}) {
  const theme = useTheme();
  const colors = pantryStatusColors(status, theme.dark);
  return (
    <Chip
      compact
      onPress={onPress}
      style={[styles.chip, { backgroundColor: colors.bg }]}
      textStyle={[styles.text, { color: colors.fg }]}
      accessibilityLabel={de.pantry.statusLabel(de.pantryStatus[status])}
      accessibilityHint={de.pantry.statusHint}
    >
      {de.pantryStatus[status]}
    </Chip>
  );
}

const styles = StyleSheet.create({
  chip: { minWidth: 64, justifyContent: 'center' },
  text: { fontWeight: '600' },
});
