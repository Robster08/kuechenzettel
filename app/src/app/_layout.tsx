import { SplashScreen, Stack } from 'expo-router';
import { ShareIntentProvider } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PaperProvider, useTheme } from 'react-native-paper';

import { DatabaseGate } from '@/db/DatabaseGate';
import { usePantryItems } from '@/db/pantry';
import { seedIfPending } from '@/db/seed';
import { AuthProvider, useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useExpiryNotifications } from '@/lib/expiryNotifications';
import { HouseholdProvider, useHousehold } from '@/lib/household';
import { SyncProvider } from '@/sync/SyncProvider';
import { CrashScreen } from '@/ui/CrashScreen';
import { ShareDialog } from '@/ui/ShareDialog';
import { darkTheme, lightTheme } from '@/ui/theme';

// Startbildschirm stehen lassen, bis feststeht, ob eine Sitzung gespeichert ist – sonst blitzt kurz
// die Anmeldung auf, obwohl man angemeldet ist.
SplashScreen.preventAutoHideAsync();

/** Expo Router zeigt diese Seite, wenn beim Zeichnen des Layouts oder eines Screens etwas abstürzt. */
export { CrashScreen as ErrorBoundary };

/**
 * Wurzel-Layout: stellt das eigene Material-3-Theme (`ui/theme.ts`, hell/dunkel nach System) und die Sitzung bereit.
 * Expo Router: Jede Datei unter src/app ist ein Screen, _layout.tsx legt die Navigation fest.
 */
export default function RootLayout() {
  const scheme = useColorScheme();
  const theme = scheme === 'dark' ? darkTheme : lightTheme;

  return (
    // Teilen aus anderen Apps (M3b): Der Provider muss außen liegen, damit ein geteilter Inhalt
    // auch beim Kaltstart ankommt; angezeigt wird er erst in `RootNavigator` (ShareDialog).
    <ShareIntentProvider>
      {/* Wurzel für Gesten (Wischen im Vorrat); muss außen um alles liegen. */}
      <GestureHandlerRootView style={styles.root}>
        <PaperProvider theme={theme}>
          <StatusBar style="auto" />
          <DatabaseGate>
            <AuthProvider>
              <HouseholdProvider>
                <SyncProvider>
                  <SplashScreenController />
                  <RootNavigator />
                </SyncProvider>
              </HouseholdProvider>
            </AuthProvider>
          </DatabaseGate>
        </PaperProvider>
      </GestureHandlerRootView>
    </ShareIntentProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });

/** Startbildschirm erst ausblenden, wenn – falls angemeldet – der Haushalt bekannt ist. */
function SplashScreenController() {
  const { session } = useAuth();
  const { status } = useHousehold();
  if (!(session && status === 'loading')) SplashScreen.hide();
  return null;
}

/**
 * Geschützte Routen (Stack.Protected): Expo Router zeigt nur die Screens, deren Bedingung gilt,
 * und wechselt von selbst, sobald sich Sitzung oder Haushalt ändern.
 * - nicht angemeldet:           Anmeldung und Rücksprung aus Magic Link / Google
 * - angemeldet, ohne Haushalt:  Onboarding (anlegen oder beitreten)
 * - angemeldet, mit Haushalt:   Tabs und Einstellungen
 */
function RootNavigator() {
  const theme = useTheme();
  const { session } = useAuth();
  const { household } = useHousehold();

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!!session && !!household}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="settings"
            options={{
              headerShown: true,
              title: de.settings.title,
              headerStyle: { backgroundColor: theme.colors.surface },
              headerTintColor: theme.colors.onSurface,
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="suggest"
            options={{
              headerShown: true,
              title: de.suggest.title,
              headerStyle: { backgroundColor: theme.colors.surface },
              headerTintColor: theme.colors.onSurface,
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="receipt"
            options={{
              headerShown: true,
              title: de.receipt.title,
              headerStyle: { backgroundColor: theme.colors.surface },
              headerTintColor: theme.colors.onSurface,
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="profile"
            options={{
              headerShown: true,
              title: de.profile.title,
              headerStyle: { backgroundColor: theme.colors.surface },
              headerTintColor: theme.colors.onSurface,
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="locations"
            options={{
              headerShown: true,
              title: de.locations.title,
              headerStyle: { backgroundColor: theme.colors.surface },
              headerTintColor: theme.colors.onSurface,
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="categories"
            options={{
              headerShown: true,
              title: de.categories.title,
              headerStyle: { backgroundColor: theme.colors.surface },
              headerTintColor: theme.colors.onSurface,
              headerShadowVisible: false,
            }}
          />
          {/* Titel und Knöpfe setzen die Rezept-Screens selbst (Stack.Screen im Screen). */}
          <Stack.Screen
            name="recipe/[id]"
            options={{
              headerShown: true,
              headerStyle: { backgroundColor: theme.colors.surface },
              headerTintColor: theme.colors.onSurface,
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="recipe-form"
            options={{
              headerShown: true,
              headerStyle: { backgroundColor: theme.colors.surface },
              headerTintColor: theme.colors.onSurface,
              headerShadowVisible: false,
            }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!!session && !household}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="auth/callback" />
        </Stack.Protected>
      </Stack>
      {/* Geteilte Inhalte erst zeigen, wenn Rezept und Liste erreichbar sind. */}
      {session && household ? <ShareDialog /> : null}
      {household ? <HouseholdTasks householdId={household.id} /> : null}
    </>
  );
}

/** Läuft im Hintergrund, sobald ein Haushalt da ist: Startdaten einspielen, ans MHD erinnern (V4). */
function HouseholdTasks({ householdId }: { householdId: string }) {
  // Ausstehende Startdaten, auch nach einem Absturz beim Anlegen des Haushalts.
  useEffect(() => {
    try {
      seedIfPending(householdId);
    } catch (error) {
      console.warn('Startdaten konnten nicht eingespielt werden', error);
    }
  }, [householdId]);
  useExpiryNotifications(usePantryItems(householdId));
  return null;
}
