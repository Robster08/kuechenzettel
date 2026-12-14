import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Divider, HelperText, Text, TextInput, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  authErrorMessage,
  isGoogleEnabled,
  sendEmailCode,
  signInWithGoogle,
  verifyEmailCode,
} from '@/lib/auth';
import { isPlausibleEmail, normalizeEmail, normalizeOtpCode, OTP_LENGTH } from '@/lib/authUrl';
import { de } from '@/lib/de';
import { isSupabaseConfigured } from '@/lib/supabase';

type Step = 'email' | 'code';
type Busy = 'google' | 'send' | 'verify' | null;

/**
 * Anmeldung: Google (ein Tipp) oder E-Mail. Bei E-Mail kommt ein 6-stelliger Code plus Magic Link;
 * der Link landet auf src/app/auth/callback.tsx. Nach erfolgreicher Anmeldung wechselt
 * das Wurzel-Layout von selbst zu den Tabs.
 */
export default function SignInScreen() {
  const theme = useTheme();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    isGoogleEnabled().then((enabled) => {
      if (active) setGoogleEnabled(enabled);
    });
    return () => {
      active = false;
    };
  }, []);

  async function run(kind: Exclude<Busy, null>, action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  function onSendCode(resend = false) {
    if (!isPlausibleEmail(email)) {
      setError(de.auth.errors.invalidEmail);
      return;
    }
    void run('send', async () => {
      await sendEmailCode(email);
      setEmail(normalizeEmail(email));
      setCode('');
      setStep('code');
      if (resend) setNotice(de.auth.codeResent);
    });
  }

  function onVerify() {
    if (code.length !== OTP_LENGTH) {
      setError(de.auth.errors.invalidCode);
      return;
    }
    void run('verify', () => verifyEmailCode(email, code));
  }

  const disabled = !isSupabaseConfigured || busy !== null;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      {/* Android läuft Edge-to-Edge: Das System schiebt den Inhalt nicht mehr selbst hoch. */}
      <KeyboardAvoidingView style={styles.safe} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text variant="headlineMedium">{de.appName}</Text>
            <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant }}>
              {de.auth.subtitle}
            </Text>
          </View>

          {!isSupabaseConfigured ? (
            <HelperText type="error" visible>
              {de.config.missingSupabase}
            </HelperText>
          ) : null}

          <Button
            mode="contained"
            icon="google"
            onPress={() => run('google', signInWithGoogle)}
            loading={busy === 'google'}
            disabled={disabled || !googleEnabled}
          >
            {de.auth.google}
          </Button>
          {isSupabaseConfigured && !googleEnabled ? (
            <HelperText type="info" visible>
              {de.auth.googleNotConfigured}
            </HelperText>
          ) : null}

          <View style={styles.dividerRow}>
            <Divider style={styles.divider} />
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {de.auth.or}
            </Text>
            <Divider style={styles.divider} />
          </View>

          {step === 'email' ? (
            <>
              <TextInput
                mode="outlined"
                label={de.auth.emailLabel}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="send"
                onSubmitEditing={() => onSendCode()}
                disabled={disabled}
              />
              <Button
                mode="outlined"
                onPress={() => onSendCode()}
                loading={busy === 'send'}
                disabled={disabled}
              >
                {de.auth.sendCode}
              </Button>
            </>
          ) : (
            <>
              <Text variant="bodyMedium">{de.auth.codeSent(email)}</Text>
              <TextInput
                mode="outlined"
                label={de.auth.codeLabel}
                value={code}
                onChangeText={(text) => setCode(normalizeOtpCode(text))}
                keyboardType="number-pad"
                maxLength={OTP_LENGTH}
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                returnKeyType="done"
                onSubmitEditing={onVerify}
                disabled={disabled}
                autoFocus
              />
              <Button
                mode="contained"
                onPress={onVerify}
                loading={busy === 'verify'}
                disabled={disabled || code.length !== OTP_LENGTH}
              >
                {de.auth.verifyCode}
              </Button>
              <View style={styles.row}>
                <Button
                  mode="text"
                  onPress={() => onSendCode(true)}
                  loading={busy === 'send'}
                  disabled={disabled}
                >
                  {de.auth.resendCode}
                </Button>
                <Button
                  mode="text"
                  onPress={() => {
                    setStep('email');
                    setCode('');
                    setError(null);
                    setNotice(null);
                  }}
                  disabled={busy !== null}
                >
                  {de.auth.changeEmail}
                </Button>
              </View>
            </>
          )}

          {error ? (
            <HelperText type="error" visible>
              {error}
            </HelperText>
          ) : null}
          {notice ? (
            <HelperText type="info" visible>
              {notice}
            </HelperText>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 12 },
  header: { alignItems: 'center', gap: 4, marginBottom: 24 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 12 },
  divider: { flex: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' },
});
