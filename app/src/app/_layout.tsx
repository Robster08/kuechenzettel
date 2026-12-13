import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, PaperProvider } from 'react-native-paper';

/**
 * Wurzel-Layout: stellt das Material-3-Theme (hell/dunkel nach System) bereit.
 * Expo Router: Jede Datei unter src/app ist ein Screen, _layout.tsx legt die Navigation fest.
 */
export default function RootLayout() {
  const scheme = useColorScheme();
  const theme = scheme === 'dark' ? MD3DarkTheme : MD3LightTheme;

  return (
    <PaperProvider theme={theme}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }} />
    </PaperProvider>
  );
}
