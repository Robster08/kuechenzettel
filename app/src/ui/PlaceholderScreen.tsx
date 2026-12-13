import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

/** Vorläufiger Inhalt für Tabs, die in späteren Meilensteinen gefüllt werden. */
export function PlaceholderScreen({ text, hint }: { text: string; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Text variant="bodyLarge" style={styles.text}>
        {text}
      </Text>
      {hint ? (
        <Text variant="bodySmall" style={[styles.text, { color: theme.colors.error }]}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  text: { textAlign: 'center' },
});
