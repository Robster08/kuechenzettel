import { useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Text, useTheme } from 'react-native-paper';

/**
 * Nach links wischen löst eine Aktion aus (rot hinterlegt mit `label`); die Zeile springt
 * danach zurück – die Liste entfernt sie selbst, sobald sich die Daten ändern.
 */
export function SwipeAction({
  label,
  onSwipe,
  children,
}: {
  label: string;
  onSwipe: () => void;
  children: ReactNode;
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
            {label}
          </Text>
        </View>
      )}
      onSwipeableOpen={() => {
        onSwipe();
        swipeable.current?.close();
      }}
    >
      {children}
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  action: { justifyContent: 'center', alignItems: 'center', width: 112 },
});
