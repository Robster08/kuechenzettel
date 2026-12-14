import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, PaperProvider } from 'react-native-paper';

import { AuthProvider, useAuth } from '@/lib/auth';

// Startbildschirm stehen lassen, bis feststeht, ob eine Sitzung gespeichert ist – sonst blitzt kurz
// die Anmeldung auf, obwohl man angemeldet ist.
SplashScreen.preventAutoHideAsync();

/**
 * Wurzel-Layout: stellt das Material-3-Theme (hell/dunkel nach System) und die Sitzung bereit.
 * Expo Router: Jede Datei unter src/app ist ein Screen, _layout.tsx legt die Navigation fest.
 */
export default function RootLayout() {
  const scheme = useColorScheme();
  const theme = scheme === 'dark' ? MD3DarkTheme : MD3LightTheme;

  return (
    <PaperProvider theme={theme}>
      <StatusBar style="auto" />
      <AuthProvider>
        <SplashScreenController />
        <RootNavigator />
      </AuthProvider>
    </PaperProvider>
  );
}

function SplashScreenController() {
  const { isLoading } = useAuth();
  if (!isLoading) SplashScreen.hide();
  return null;
}

/**
 * Geschützte Routen (Stack.Protected): Ohne Sitzung sind nur Anmeldung und Rücksprung erreichbar,
 * mit Sitzung nur die Tabs. Ändert sich die Sitzung, wechselt Expo Router selbst den Screen.
 */
function RootNavigator() {
  const { session } = useAuth();

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="auth/callback" />
      </Stack.Protected>
    </Stack>
  );
}
