import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Divider,
  HelperText,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  householdNameOrDefault,
  INVITATION_CODE_LENGTH,
  isCompleteInvitationCode,
  normalizeInvitationCode,
} from '@/domain/household';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { householdErrorMessage, useHousehold } from '@/lib/household';

type Busy = 'create' | 'join' | null;

/**
 * Erststart nach der Anmeldung: neuen Haushalt anlegen oder per Einladungscode beitreten.
 * Danach wechselt das Wurzel-Layout von selbst zu den Tabs.
 */
export default function OnboardingScreen() {
  const theme = useTheme();
  const { signOut } = useAuth();
  const { status, reload, createHousehold, joinHousehold } = useHousehold();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: Exclude<Busy, null>, action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(householdErrorMessage(e));
      setBusy(null);
    }
    // Bei Erfolg wird dieser Screen ausgeblendet – busy bleibt bis dahin gesetzt.
  }

  const onCreate = () =>
    run('create', () => createHousehold(householdNameOrDefault(name, de.household.defaultName)));
  const onJoin = () => {
    if (!isCompleteInvitationCode(code)) return;
    void run('join', () => joinHousehold(code));
  };

  const background = { backgroundColor: theme.colors.background };

  if (status !== 'ready') {
    return (
      <SafeAreaView style={[styles.safe, styles.center, background]}>
        {status === 'loading' ? (
          <ActivityIndicator />
        ) : (
          <>
            <Text variant="bodyLarge">{de.household.loadFailed}</Text>
            <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
              {de.household.errors.network}
            </Text>
            <Button mode="contained" onPress={() => void reload()}>
              {de.household.retry}
            </Button>
            <Button mode="text" onPress={() => void signOut()}>
              {de.auth.signOut}
            </Button>
          </>
        )}
      </SafeAreaView>
    );
  }

  const disabled = busy !== null;

  return (
    <SafeAreaView style={[styles.safe, background]}>
      <KeyboardAvoidingView style={styles.safe} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text variant="headlineMedium">{de.household.welcomeTitle}</Text>
            <Text
              variant="bodyLarge"
              style={[styles.centerText, { color: theme.colors.onSurfaceVariant }]}
            >
              {de.household.welcomeText}
            </Text>
          </View>

          <Text variant="titleMedium">{de.household.createTitle}</Text>
          <TextInput
            mode="outlined"
            label={de.household.nameLabel}
            placeholder={de.household.defaultName}
            value={name}
            onChangeText={setName}
            autoCapitalize="sentences"
            returnKeyType="done"
            onSubmitEditing={() => void onCreate()}
            disabled={disabled}
          />
          <Button
            mode="contained"
            onPress={() => void onCreate()}
            loading={busy === 'create'}
            disabled={disabled}
          >
            {de.household.create}
          </Button>

          <View style={styles.dividerRow}>
            <Divider style={styles.divider} />
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {de.household.or}
            </Text>
            <Divider style={styles.divider} />
          </View>

          <Text variant="titleMedium">{de.household.joinTitle}</Text>
          <TextInput
            mode="outlined"
            label={de.household.codeLabel}
            value={code}
            onChangeText={(text) => setCode(normalizeInvitationCode(text))}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={INVITATION_CODE_LENGTH + 4}
            returnKeyType="done"
            onSubmitEditing={onJoin}
            disabled={disabled}
          />
          <HelperText type="info" visible>
            {de.household.codeHint}
          </HelperText>
          <Button
            mode="outlined"
            onPress={onJoin}
            loading={busy === 'join'}
            disabled={disabled || !isCompleteInvitationCode(code)}
          >
            {de.household.join}
          </Button>

          {error ? (
            <HelperText type="error" visible>
              {error}
            </HelperText>
          ) : null}

          <Button
            mode="text"
            onPress={() => void signOut()}
            disabled={disabled}
            style={styles.signOut}
          >
            {de.auth.signOut}
          </Button>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 12 },
  header: { alignItems: 'center', gap: 8, marginBottom: 16 },
  centerText: { textAlign: 'center' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 12 },
  divider: { flex: 1 },
  signOut: { marginTop: 16 },
});
