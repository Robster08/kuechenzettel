import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, View } from 'react-native';
import {
  Button,
  Divider,
  HelperText,
  List,
  SegmentedButtons,
  Switch,
  Text,
  useTheme,
} from 'react-native-paper';

import { useCatalogCounts, useOutboxCounts } from '@/db/catalog';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { createInvitation, householdErrorMessage, useHousehold } from '@/lib/household';
import {
  EXPIRY_DAY_OPTIONS,
  useExpiryDays,
  useShoppingView,
  useShowAddedBy,
  type ShoppingView,
} from '@/lib/preferences';
import { ReleaseNotesDialog } from '@/ui/ReleaseNotesDialog';

const appVersion = Constants.expoConfig?.version ?? '–';
/** Datum des laufenden OTA-Updates; null beim mitgelieferten Bundle (z. B. im Development Build). */
const updatedAt =
  Updates.isEmbeddedLaunch || !Updates.createdAt
    ? null
    : Updates.createdAt.toLocaleDateString('de-DE');

/**
 * Einstellungen: Haushalt, Kategorien, Lagerorte, Abgleich, Konto und Info (Version, Neuigkeiten). Bearbeiten von Artikeln
 * und Import kommt mit späteren Meilensteinen dazu; der Katalog wird nur gezählt.
 */
export default function SettingsScreen() {
  const theme = useTheme();
  const { session, signOut } = useAuth();
  const { household } = useHousehold();
  const catalog = useCatalogCounts(household?.id ?? '');
  const outboxCounts = useOutboxCounts();
  const [showAddedBy, setShowAddedBy] = useShowAddedBy();
  const [shoppingView, setShoppingView] = useShoppingView();
  const [expiryDays, setExpiryDays] = useExpiryDays();
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showNotes, setShowNotes] = useState(false);

  async function onInvite() {
    setBusy(true);
    setError(null);
    try {
      setCode(await createInvitation());
    } catch (e) {
      setError(householdErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function confirmSignOut() {
    Alert.alert(de.auth.signOutConfirmTitle, de.auth.signOutConfirmText, [
      { text: de.auth.cancel, style: 'cancel' },
      { text: de.auth.signOut, style: 'destructive', onPress: () => void signOut() },
    ]);
  }

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.background }}
      contentContainerStyle={styles.content}
    >
      <List.Section>
        <List.Subheader>{de.settings.householdSection}</List.Subheader>
        <List.Item
          title={household?.name ?? ''}
          description={
            catalog.items > 0
              ? de.settings.catalog(catalog.items, catalog.categories, catalog.locations)
              : de.settings.catalogEmpty
          }
          left={(props) => <List.Icon {...props} icon="home-outline" />}
        />
        <List.Item
          title={de.settings.categories}
          description={de.settings.categoriesHint}
          onPress={() => router.push('/categories')}
          left={(props) => <List.Icon {...props} icon="sort" />}
          right={(props) => <List.Icon {...props} icon="chevron-right" />}
        />
        <List.Item
          title={de.settings.locations}
          description={de.settings.locationsHint}
          onPress={() => router.push('/locations')}
          left={(props) => <List.Icon {...props} icon="fridge-outline" />}
          right={(props) => <List.Icon {...props} icon="chevron-right" />}
        />
        <List.Item
          title={de.settings.shoppingView}
          description={de.settings.shoppingViewHint}
          left={(props) => <List.Icon {...props} icon="view-grid-outline" />}
        />
        <SegmentedButtons
          style={styles.segments}
          density="small"
          value={shoppingView}
          onValueChange={(value) => setShoppingView(value as ShoppingView)}
          buttons={[
            { value: 'tiles', label: de.settings.shoppingViewTiles, icon: 'view-grid-outline' },
            { value: 'list', label: de.settings.shoppingViewList, icon: 'format-list-bulleted' },
          ]}
        />
        <List.Item
          title={de.settings.showAddedBy}
          description={de.settings.showAddedByHint}
          onPress={() => setShowAddedBy(!showAddedBy)}
          left={(props) => <List.Icon {...props} icon="circle-medium" />}
          right={() => <Switch value={showAddedBy} onValueChange={setShowAddedBy} />}
        />
        <List.Item
          title={de.settings.expiryDays}
          description={de.settings.expiryDaysHint}
          left={(props) => <List.Icon {...props} icon="clock-alert-outline" />}
        />
        <SegmentedButtons
          style={styles.segments}
          density="small"
          value={String(expiryDays)}
          onValueChange={(value) => setExpiryDays(Number(value))}
          buttons={EXPIRY_DAY_OPTIONS.map((days) => ({
            value: String(days),
            label: de.settings.expiryDayOption(days),
          }))}
        />
        <List.Item
          title={de.settings.syncTitle}
          description={[
            outboxCounts.pending > 0
              ? de.settings.syncPending(outboxCounts.pending)
              : de.settings.syncDone,
            outboxCounts.rejected > 0 ? de.settings.syncRejected(outboxCounts.rejected) : null,
          ]
            .filter(Boolean)
            .join('\n')}
          descriptionNumberOfLines={2}
          left={(props) => <List.Icon {...props} icon="sync" />}
        />
        <View style={styles.block}>
          <Button
            mode="contained-tonal"
            icon="account-plus-outline"
            onPress={() => void onInvite()}
            loading={busy}
            disabled={busy}
          >
            {de.settings.invite}
          </Button>
          {code ? (
            <View style={styles.codeBox}>
              <Text variant="displaySmall" selectable style={styles.code}>
                {code}
              </Text>
              <Text
                variant="bodyMedium"
                style={[styles.center, { color: theme.colors.onSurfaceVariant }]}
              >
                {de.settings.inviteText}
              </Text>
              <Button
                mode="outlined"
                icon="share-variant"
                onPress={() => void Share.share({ message: de.settings.shareMessage(code) })}
              >
                {de.settings.share}
              </Button>
            </View>
          ) : null}
          {error ? (
            <HelperText type="error" visible>
              {error}
            </HelperText>
          ) : null}
        </View>
      </List.Section>

      <Divider />

      <List.Section>
        <List.Subheader>{de.settings.accountSection}</List.Subheader>
        {session?.user.email ? (
          <List.Item
            title={de.settings.signedInAs(session.user.email)}
            left={(props) => <List.Icon {...props} icon="account-circle-outline" />}
          />
        ) : null}
        <View style={styles.block}>
          <Button mode="outlined" icon="logout" onPress={confirmSignOut}>
            {de.auth.signOut}
          </Button>
        </View>
      </List.Section>

      <Divider />

      <List.Section>
        <List.Subheader>{de.settings.infoSection}</List.Subheader>
        <List.Item
          title={de.settings.releaseNotes}
          description={de.settings.releaseNotesHint(de.releaseNotes.entries[0]?.date ?? '')}
          onPress={() => setShowNotes(true)}
          left={(props) => <List.Icon {...props} icon="bullhorn-outline" />}
          right={(props) => <List.Icon {...props} icon="chevron-right" />}
        />
        <List.Item
          title={de.settings.version(appVersion, updatedAt)}
          left={(props) => <List.Icon {...props} icon="information-outline" />}
        />
      </List.Section>
      {showNotes ? <ReleaseNotesDialog onDismiss={() => setShowNotes(false)} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  segments: { marginHorizontal: 16, marginBottom: 8 },
  content: { paddingBottom: 32 },
  block: { paddingHorizontal: 16, gap: 12 },
  codeBox: { alignItems: 'center', gap: 12, paddingVertical: 8 },
  code: { letterSpacing: 6, fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
});
