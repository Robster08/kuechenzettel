import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { List, Text, useTheme } from 'react-native-paper';

import type { PantryStatus } from '@/domain/shopping';
import { de } from '@/lib/de';

import { PantryStatusChip } from './PantryStatusChip';

/**
 * Eine Zeile im Vorrat: Name, MHD, 🛒 wenn auf der Liste, Status-Chip.
 * Nach links wischen setzt auf „leer“ (C2); die Zeile springt danach zurück.
 * Langes Drücken öffnet die Detailansicht.
 */
export function PantryRow({
  name,
  description,
  descriptionTone,
  status,
  onList,
  onTapStatus,
  onSwipeEmpty,
  onLongPress,
  background,
}: {
  name: string;
  description?: string;
  /** MHD hervorheben: abgelaufen (rot) oder bald (bernstein). */
  descriptionTone?: 'expired' | 'soon';
  status: PantryStatus;
  onList: boolean;
  onTapStatus: () => void;
  onSwipeEmpty: () => void;
  onLongPress: () => void;
  /** Fläche der Zeile (in einer Karte); deckend, damit die Wisch-Fläche verdeckt bleibt. */
  background?: string;
}) {
  const theme = useTheme();
  const swipeable = useRef<SwipeableMethods>(null);

  return (
    <ReanimatedSwipeable
      ref={swipeable}
      friction={2}
      rightThreshold={64}
      overshootRight={false}
      renderRightActions={() => (
        <View style={[styles.action, { backgroundColor: theme.colors.errorContainer }]}>
          <Text variant="labelLarge" style={{ color: theme.colors.onErrorContainer }}>
            {de.pantry.swipeEmpty}
          </Text>
        </View>
      )}
      onSwipeableOpen={() => {
        onSwipeEmpty();
        swipeable.current?.close();
      }}
    >
      <List.Item
        style={{ backgroundColor: background ?? theme.colors.background }}
        title={name}
        description={description}
        descriptionStyle={
          descriptionTone === 'expired'
            ? { color: theme.colors.error, fontWeight: 'bold' }
            : descriptionTone === 'soon'
              ? { color: theme.colors.tertiary, fontWeight: 'bold' }
              : undefined
        }
        onLongPress={onLongPress}
        accessibilityHint={`${de.pantry.swipeHint}. ${de.pantry.detailsHint}`}
        right={() => (
          <View style={styles.right}>
            {onList ? (
              <View accessible accessibilityLabel={de.pantry.onList}>
                <List.Icon icon="cart-outline" color={theme.colors.primary} />
              </View>
            ) : null}
            <PantryStatusChip status={status} onPress={onTapStatus} />
          </View>
        )}
      />
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  action: { justifyContent: 'center', alignItems: 'center', width: 112 },
});
