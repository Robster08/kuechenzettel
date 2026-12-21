import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

/** Abschnitt mit Überschrift und Karte – für Einstellungen und Haushaltsprofil. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View>
      <Text variant="titleSmall" accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <View style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontWeight: '700', paddingTop: 20, paddingBottom: 8 },
  card: { borderRadius: 16, overflow: 'hidden', paddingVertical: 4 },
});
