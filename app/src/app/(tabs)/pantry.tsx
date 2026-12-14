import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { Divider, List, Snackbar, Surface, Text, TextInput, useTheme } from 'react-native-paper';

import { normalizeItemName } from '@/domain/names';
import { formatBestBefore, groupByLocation, nextPantryStatus } from '@/domain/pantry';
import { parseQuickInput, searchItems, type PantryStatus } from '@/domain/shopping';
import {
  addItemToPantry,
  addTextToPantry,
  changePantryStatus,
  setAutoAddToList,
  setPantryBestBefore,
  setPantryLocation,
  setTrackInPantry,
  undoPantryChange,
  usePantryItems,
  useStorageLocations,
  type PantryAddResult,
  type PantryChange,
} from '@/db/pantry';
import { useSearchableItems, type Actor } from '@/db/shopping';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { PantryDetailDialog } from '@/ui/PantryDetailDialog';
import { PantryRow } from '@/ui/PantryRow';
import { useSync } from '@/sync/SyncProvider';

/** Hinweis unten; nach einer Änderung an der Liste mit „Rückgängig“. */
type Notice = { text: string; change?: PantryChange; untrackedItemId?: string };

/**
 * Vorrat: was zuhause ist, nach Lagerort gruppiert, mit Status-Chip und MHD.
 * Oben dieselbe Schnell-Eingabe wie bei der Liste. Liest und schreibt nur die lokale Datenbank.
 */
export default function PantryScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { household } = useHousehold();
  const householdId = household?.id ?? '';
  const actor: Actor = { householdId, userId: session?.user.id ?? '' };

  const entries = usePantryItems(householdId);
  const locations = useStorageLocations(householdId);
  const catalog = useSearchableItems(householdId);
  // Für die MHD-Anzeige genügt das Datum beim Öffnen des Screens.
  const [today] = useState(() => new Date());

  const [text, setText] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  // Offene Detailansicht: nur die Id merken, der Eintrag selbst kommt live aus der Datenbank.
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const details = entries.find((e) => e.id === detailsId) ?? null;
  const { syncNow } = useSync();
  const [refreshing, setRefreshing] = useState(false);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await syncNow();
    } catch {
      setNotice({ text: de.shopping.syncFailed });
    } finally {
      setRefreshing(false);
    }
  }

  const knownNames = useMemo(() => catalog.map((i) => i.nameNormalized), [catalog]);
  const parsed = useMemo(() => parseQuickInput(text, knownNames), [text, knownNames]);
  const suggestions = useMemo(() => searchItems(parsed.name, catalog), [parsed.name, catalog]);
  const hasExactMatch = suggestions.some(
    (s) => s.nameNormalized === normalizeItemName(parsed.name),
  );
  const sections = useMemo(
    () => groupByLocation(entries, locations, de.pantry.noLocation),
    [entries, locations],
  );

  function report(result: PantryAddResult | null) {
    setText('');
    if (!result) return;
    const name = result.itemName;
    const text = result.createdItem
      ? de.pantry.createdItem(name)
      : result.kind === 'alreadyAvailable'
        ? de.pantry.alreadyAvailable(name)
        : result.removedFromList
          ? de.pantry.takenOffList(name)
          : result.kind === 'restock'
            ? de.pantry.restocked(name)
            : de.pantry.added(name);
    setNotice({ text });
  }

  /** Status setzen; landet der Artikel dabei auf der Liste oder fliegt runter, mit Rückgängig. */
  function onChangeStatus(pantryItemId: string, status: PantryStatus) {
    const change = changePantryStatus(actor, pantryItemId, status);
    if (!change || change.list.kind === 'none') {
      setNotice(null);
      return;
    }
    setNotice({
      text:
        change.list.kind === 'add'
          ? de.pantry.putOnList(change.itemName)
          : de.pantry.takenOffList(change.itemName),
      change,
    });
  }

  function onUntrack(itemId: string, itemName: string) {
    setDetailsId(null);
    setTrackInPantry(itemId, false);
    setNotice({ text: de.pantry.untracked(itemName), untrackedItemId: itemId });
  }

  /** Enter übergibt den Text des Ereignisses (siehe Einkaufsliste: React-Zustand hinkt evtl. nach). */
  function onSubmit(input: string) {
    if (!input.trim()) return;
    report(addTextToPantry(actor, input));
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.colors.background }]}
      behavior="padding"
    >
      <View style={styles.inputArea}>
        <TextInput
          mode="outlined"
          dense
          placeholder={de.pantry.inputPlaceholder}
          value={text}
          onChangeText={setText}
          onSubmitEditing={(e) => onSubmit(e.nativeEvent.text)}
          submitBehavior="submit"
          returnKeyType="done"
          autoCorrect={false}
          left={<TextInput.Icon icon="plus" />}
          right={text ? <TextInput.Icon icon="close" onPress={() => setText('')} /> : undefined}
        />
        {parsed.name ? (
          <Surface style={styles.suggestions} elevation={2}>
            {suggestions.map((s) => (
              <List.Item
                key={s.id}
                title={s.name}
                onPress={() => report(addItemToPantry(actor, s.id))}
                left={(props) => <List.Icon {...props} icon="home-plus-outline" />}
              />
            ))}
            {!hasExactMatch ? (
              <List.Item
                title={de.pantry.addNew(parsed.name)}
                onPress={() => onSubmit(text)}
                left={(props) => <List.Icon {...props} icon="plus-circle-outline" />}
              />
            ) : null}
          </Surface>
        ) : null}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(entry) => entry.id}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={sections.length === 0 ? styles.emptyContainer : undefined}
        ListEmptyComponent={
          <Text
            variant="bodyLarge"
            style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}
          >
            {de.pantry.empty}
          </Text>
        }
        renderSectionHeader={({ section }) => (
          <List.Subheader style={{ backgroundColor: theme.colors.background }}>
            {section.title.toUpperCase()}
          </List.Subheader>
        )}
        renderItem={({ item: entry }) => (
          <PantryRow
            name={entry.itemName}
            description={
              entry.bestBefore
                ? de.pantry.bestBefore(formatBestBefore(entry.bestBefore, today))
                : undefined
            }
            status={entry.status}
            onList={entry.onListId !== null}
            onTapStatus={() => onChangeStatus(entry.id, nextPantryStatus(entry.status))}
            onSwipeEmpty={() => onChangeStatus(entry.id, 'empty')}
            onLongPress={() => setDetailsId(entry.id)}
          />
        )}
        ItemSeparatorComponent={Divider}
        stickySectionHeadersEnabled
      />

      {details ? (
        <PantryDetailDialog
          key={details.id}
          entry={details}
          locations={locations}
          today={today}
          onLocation={(locationId) => setPantryLocation(details.id, locationId)}
          onBestBefore={(bestBefore) => setPantryBestBefore(details.id, bestBefore)}
          onAutoAddToList={(value) => setAutoAddToList(details.itemId, value)}
          onUntrack={() => onUntrack(details.itemId, details.itemName)}
          onDismiss={() => setDetailsId(null)}
        />
      ) : null}

      <Snackbar
        visible={notice !== null}
        onDismiss={() => setNotice(null)}
        duration={5000}
        action={
          notice?.change || notice?.untrackedItemId
            ? {
                label: de.pantry.undo,
                onPress: () => {
                  if (notice.change) undoPantryChange(notice.change);
                  if (notice.untrackedItemId) setTrackInPantry(notice.untrackedItemId, true);
                },
              }
            : undefined
        }
      >
        {notice?.text}
      </Snackbar>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inputArea: { padding: 12, paddingBottom: 4, gap: 8, zIndex: 1 },
  suggestions: { borderRadius: 12, overflow: 'hidden' },
  emptyContainer: { flexGrow: 1, justifyContent: 'center' },
  empty: { textAlign: 'center', padding: 24 },
});
