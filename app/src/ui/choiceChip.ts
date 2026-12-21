import type { MD3Theme } from 'react-native-paper';

/**
 * Props für einen Auswahl-Chip: gewählt = gefüllt in der Markenfarbe, sonst umrandet. Ohne Haken,
 * damit der Chip beim Wählen nicht breiter wird und die Zeile nicht umbricht.
 */
export function choiceChipProps(theme: MD3Theme, selected: boolean) {
  return {
    selected,
    showSelectedCheck: false,
    mode: selected ? ('flat' as const) : ('outlined' as const),
    style: selected ? { backgroundColor: theme.colors.primaryContainer } : undefined,
    textStyle: selected ? { color: theme.colors.onPrimaryContainer } : undefined,
    accessibilityState: { selected },
  };
}
