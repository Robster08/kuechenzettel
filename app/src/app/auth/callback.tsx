import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, HelperText, Text, useTheme } from 'react-native-paper';

import { authErrorMessage, exchangeAuthCode } from '@/lib/auth';
import { de } from '@/lib/de';

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Ziel von `kuechenzettel://auth/callback?code=…` (Magic Link aus der E-Mail, Google-Rücksprung).
 * Tauscht den Code gegen eine Sitzung; danach wechselt das Wurzel-Layout von selbst zu den Tabs.
 */
export default function AuthCallbackScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{
    code?: string;
    error?: string;
    error_description?: string;
  }>();
  const code = first(params.code);
  const linkError = first(params.error_description) ?? first(params.error);
  const [error, setError] = useState<string | null>(
    linkError || !code ? de.auth.errors.linkExpired : null,
  );

  useEffect(() => {
    if (!code || linkError) return;
    exchangeAuthCode(code).catch((e: unknown) => setError(authErrorMessage(e)));
  }, [code, linkError]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {error ? (
        <>
          <HelperText type="error" visible style={styles.text}>
            {error}
          </HelperText>
          <Button mode="contained" onPress={() => router.replace('/sign-in')}>
            {de.auth.backToSignIn}
          </Button>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" />
          <Text variant="bodyLarge">{de.auth.signingIn}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  text: { textAlign: 'center' },
});
