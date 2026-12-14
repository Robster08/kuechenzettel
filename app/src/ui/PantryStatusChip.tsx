import { StyleSheet } from 'react-native';
import { Chip, useTheme } from 'react-native-paper';

import type { PantryStatus } from '@/domain/shopping';
import { de } from '@/lib/de';

/** Ampelfarben je Status (C1: da = grün, knapp = gelb, leer = rot), hell und dunkel. */
const COLORS: Record<'light' | 'dark', Record<PantryStatus, { bg: string; fg: string }>> = {
  light: {
    available: { bg: '#C8E6C9', fg: '#1B5E20' },
    low: { bg: '#FFF0B3', fg: '#6D5200' },
    empty: { bg: '#FFCDD2', fg: '#B71C1C' },
  },
  dark: {
    available: { bg: '#1F4D22', fg: '#B9E4BB' },
    low: { bg: '#4D3D00', fg: '#FFE08A' },
    empty: { bg: '#5E1B1B', fg: '#F4A9A9' },
  },
};

/** Farben eines Status für das aktuelle Theme (auch für den „da“-Hinweis in der Liste). */
export function pantryStatusColors(status: PantryStatus, dark: boolean) {
  return COLORS[dark ? 'dark' : 'light'][status];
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
