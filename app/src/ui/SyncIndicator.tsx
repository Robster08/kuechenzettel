import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import { de } from '@/lib/de';
import { useSync } from '@/sync/SyncProvider';
import type { SyncIndicator as Indicator } from '@/sync/status';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const ICONS: Record<Exclude<Indicator, 'ok'>, IconName> = {
  offline: 'cloud-off-outline',
  error: 'cloud-alert-outline',
  pending: 'cloud-upload-outline',
};

/**
 * Dezente Anzeige im Kopf: nur sichtbar, wenn das Gerät offline ist, der Abgleich hakt oder
 * Änderungen noch nicht übertragen sind. Antippen öffnet die Einstellungen (Abschnitt „Abgleich“).
 */
export function SyncIndicator() {
  const theme = useTheme();
  const { indicator } = useSync();
  if (indicator === 'ok') return null;

  const color = indicator === 'error' ? theme.colors.error : theme.colors.onSurfaceVariant;
  const label = de.sync.indicator[indicator];

  return (
    <Pressable
      style={styles.row}
      onPress={() => router.push('/settings')}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
    >
      <MaterialCommunityIcons name={ICONS[indicator]} size={18} color={color} />
      <Text variant="labelMedium" style={{ color }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
});
