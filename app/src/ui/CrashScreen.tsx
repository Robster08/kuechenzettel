import type { ErrorBoundaryProps } from 'expo-router';
import { SplashScreen } from 'expo-router';
import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { Button, PaperProvider, Text } from 'react-native-paper';

import { de } from '@/lib/de';

import { darkTheme, lightTheme } from './theme';

/**
 * Fehlerseite statt leerem Bildschirm, wenn beim Zeichnen der App etwas abstürzt (`ErrorBoundary`
 * im Wurzel-Layout). Sie steht außerhalb aller Provider und bringt das Theme deshalb selbst mit.
 * Fehler in Ereignissen und async-Funktionen kommen hier nicht an; die fängt jede Stelle selbst ab.
 */
export function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  const theme = useColorScheme() === 'dark' ? darkTheme : lightTheme;

  // Beim Absturz während des Starts steht sonst der Startbildschirm davor.
  useEffect(() => {
    SplashScreen.hide();
  }, []);

  // Neu starten übernimmt auch ein inzwischen geladenes Update mit der Korrektur. In der
  // Entwicklung lehnt expo-updates das ab, dann nur neu zeichnen.
  function restart() {
    Updates.reloadAsync().catch(() => retry());
  }

  return (
    <PaperProvider theme={theme}>
      <View style={[styles.center, { backgroundColor: theme.colors.background }]}>
        <Text variant="titleLarge" style={styles.text}>
          {de.crash.title}
        </Text>
        <Text variant="bodyMedium" style={styles.text}>
          {de.crash.text}
        </Text>
        <Button mode="contained" icon="reload" onPress={restart}>
          {de.crash.reload}
        </Button>
        <Text
          variant="bodySmall"
          selectable
          numberOfLines={4}
          style={[styles.text, { color: theme.colors.onSurfaceVariant }]}
        >
          {error.message}
        </Text>
      </View>
    </PaperProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  text: { textAlign: 'center' },
});
