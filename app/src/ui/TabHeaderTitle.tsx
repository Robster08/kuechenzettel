import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

/** Großer Bildschirmtitel links, optional mit Untertitel („9 Artikel offen“) – redesign.md, R1. */
export function TabHeaderTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const theme = useTheme();
  return (
    <View accessibilityRole="header">
      <Text variant="headlineSmall" style={styles.title}>
        {title}
      </Text>
      {subtitle ? (
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontWeight: '700' },
});
