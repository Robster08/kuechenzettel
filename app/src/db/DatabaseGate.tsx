import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { SplashScreen } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import { de } from '@/lib/de';

import { db } from './client';
import { migrations } from './migrations/migrations';

/**
 * Bringt die lokale Datenbank beim Start auf den neuesten Stand (Migrationen) und zeigt
 * erst danach die App. Solange bleibt der Startbildschirm stehen.
 */
export function DatabaseGate({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { success, error } = useMigrations(db, migrations);

  if (error) {
    SplashScreen.hide();
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.background }]}>
        <Text variant="titleMedium">{de.database.migrationFailed}</Text>
        <Text variant="bodySmall" style={{ color: theme.colors.error }}>
          {error.message}
        </Text>
      </View>
    );
  }
  if (!success) return null;
  return children;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
});
