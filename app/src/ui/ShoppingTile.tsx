import { StyleSheet, View } from 'react-native';
import { Icon, Text, TouchableRipple, useTheme } from 'react-native-paper';

import { de } from '@/lib/de';
import type { CategoryTint } from '@/ui/categoryPalette';
import { pantryStatusColors } from '@/ui/PantryStatusChip';

/**
 * Eine Kachel der Einkaufsliste: Name (bis zwei Zeilen) und Menge. Antippen hakt ab, lange
 * drücken öffnet Menge/Kategorie/Entfernen. Oben klein: „da“, Herkunft und Farbpunkt der Person.
 */
export function ShoppingTile({
  name,
  note,
  inPantry,
  sourceIcon,
  sourceLabel,
  dotColor,
  dotLabel,
  big,
  tint,
  onPress,
  onLongPress,
  accessibilityHint,
}: {
  name: string;
  note: string | null;
  inPantry: boolean;
  sourceIcon: string | null;
  sourceLabel?: string;
  dotColor?: string;
  dotLabel?: string;
  big: boolean;
  /** Farbe des Ladenbereichs; ohne Bereich neutral. */
  tint: CategoryTint | null;
  onPress: () => void;
  onLongPress: () => void;
  accessibilityHint: string;
}) {
  const theme = useTheme();
  const pantryColors = pantryStatusColors('available', theme.dark);
  const label = [
    name,
    note,
    inPantry ? de.shopping.inPantryLabel : null,
    sourceIcon ? sourceLabel : null,
    dotColor ? dotLabel : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <TouchableRipple
      onPress={onPress}
      onLongPress={onLongPress}
      borderless
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={[
        styles.tile,
        big && styles.bigTile,
        { backgroundColor: tint?.bg ?? theme.colors.elevation.level2 },
      ]}
    >
      <View style={styles.content}>
        <View style={styles.marks} pointerEvents="none">
          {inPantry ? (
            <Text
              variant="labelSmall"
              style={[
                styles.inPantry,
                { backgroundColor: pantryColors.bg, color: pantryColors.fg },
              ]}
            >
              {de.shopping.inPantry}
            </Text>
          ) : null}
          {sourceIcon ? (
            <Icon source={sourceIcon} size={14} color={theme.colors.onSurfaceVariant} />
          ) : null}
          <View style={styles.flex} />
          {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
        </View>
        <Text
          variant={big ? 'titleMedium' : 'bodyMedium'}
          numberOfLines={2}
          style={[styles.name, big && styles.bigName]}
        >
          {name}
        </Text>
        {note ? (
          <Text
            variant={big ? 'bodyMedium' : 'bodySmall'}
            numberOfLines={1}
            style={[styles.name, { color: tint?.fg ?? theme.colors.onSurfaceVariant }]}
          >
            {note}
          </Text>
        ) : null}
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, borderRadius: 12, minHeight: 64 },
  bigTile: { minHeight: 104 },
  content: { flex: 1, padding: 6, paddingTop: 4, justifyContent: 'center' },
  marks: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 14 },
  flex: { flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  inPantry: {
    borderRadius: 6,
    paddingHorizontal: 4,
    overflow: 'hidden',
    fontWeight: '600',
  },
  name: { textAlign: 'center' },
  bigName: { fontSize: 20, lineHeight: 26 },
});
