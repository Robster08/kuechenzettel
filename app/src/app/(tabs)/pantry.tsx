import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import {
  Divider,
  IconButton,
  List,
  Searchbar,
  SegmentedButtons,
  Snackbar,
  Surface,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';

import { normalizeItemName } from '@/domain/names';
import {
  daysUntil,
  expiringEntries,
  expiryState,
  filterPantry,
  formatBestBefore,
  groupByLocation,
  groupByStatus,
  nextPantryStatus,
} from '@/domain/pantry';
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
import { useExpiryDays, usePantryGrouping, type PantryGrouping } from '@/lib/preferences';
import { PantryDetailDialog } from '@/ui/PantryDetailDialog';
import { PantryRow } from '@/ui/PantryRow';
import { useSync } from '@/sync/SyncProvider';

/** Hinweis unten; nach einer Änderung an der Liste mit „Rückgängig“. */
type Notice = { text: string; change?: PantryChange; untrackedItemId?: string };

/**
 * Vorrat: was zuhause ist, nach Lagerort oder Status gruppiert, mit Status-Chip und MHD.
 * Oben dieselbe Schnell-Eingabe wie bei der Liste, darunter Gruppierung und Suche (Lupe), über
 * der Liste ein Hinweis auf bald ablaufende Einträge. Liest und schreibt nur lokal.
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
  // Bei jedem Rendern neu, damit „heute“ auch stimmt, wenn die App über Nacht offen bleibt.
  const today = new Date();
  const [expiryDays] = useExpiryDays();
  const [grouping, setGrouping] = usePantryGrouping();

  const [text, setText] = useState('');
  // Suche über dem Vorrat (null = zu). Getrennt von der Schnell-Eingabe, deren Vorschläge die
  // Liste verdecken würden.
  const [search, setSearch] = useState<string | null>(null);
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
  const filtered = useMemo(() => filterPantry(entries, search ?? ''), [entries, search]);
  const sections = useMemo(
    () =>
      grouping === 'status'
        ? groupByStatus(filtered, de.pantry.statusGroups)
        : groupByLocation(filtered, locations, de.pantry.noLocation),
    [filtered, locations, grouping],
  );
  // Beim Suchen kein Ablauf-Hinweis – dann zählt nur, was zum Suchtext passt.
  const expiring = search?.trim() ? [] : expiringEntries(entries, today, expiryDays);

  /** MHD-Text und Hervorhebung einer Zeile. */
  function describeBestBefore(bestBefore: string | null) {
    if (!bestBefore) return { text: undefined, tone: undefined };
    const date = formatBestBefore(bestBefore, today);
    const state = expiryState(bestBefore, today, expiryDays);
    const days = daysUntil(bestBefore, today) ?? 0;
    if (state === 'expired') return { text: de.pantry.expiredSince(date), tone: state };
    if (state === 'soon') {
      return {
        text: days === 0 ? de.pantry.expiresToday : de.pantry.expiresIn(date, days),
        tone: state,
      };
    }
    return { text: de.pantry.bestBefore(date), tone: undefined };
  }

  function report(result: PantryAddResult | null) {
    setText('');
    if (!result) return;
    const name = result.itemName;
    const text = result.createdItem
      ? de.pantry.createdItem(name, result.locationName)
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
        <View style={styles.toolbar}>
          <SegmentedButtons
            style={styles.flex}
            density="small"
            value={grouping}
            onValueChange={(value) => setGrouping(value as PantryGrouping)}
            buttons={[
              { value: 'location', label: de.pantry.groupByLocation, icon: 'fridge-outline' },
              { value: 'status', label: de.pantry.groupByStatus, icon: 'traffic-light-outline' },
            ]}
          />
          <IconButton
            icon={search === null ? 'magnify' : 'magnify-close'}
            mode={search === null ? undefined : 'contained-tonal'}
            accessibilityLabel={de.pantry.search}
            onPress={() => setSearch(search === null ? '' : null)}
          />
        </View>
        {search !== null ? (
          <Searchbar
            autoFocus
            mode="bar"
            placeholder={de.pantry.searchPlaceholder}
            value={search}
            onChangeText={setSearch}
            onClearIconPress={() => setSearch(null)}
          />
        ) : null}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(entry) => entry.id}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={sections.length === 0 ? styles.emptyContainer : undefined}
        ListHeaderComponent={
          expiring.length > 0 ? (
            <Surface
              style={[styles.expiring, { backgroundColor: theme.colors.secondaryContainer }]}
              elevation={0}
            >
              <List.Subheader style={{ color: theme.colors.onSecondaryContainer }}>
                {de.pantry.expiringTitle(expiring.length)}
              </List.Subheader>
              {expiring.map((entry) => {
                const info = describeBestBefore(entry.bestBefore);
                return (
                  <List.Item
                    key={entry.id}
                    title={entry.itemName}
                    description={info.text}
                    descriptionStyle={
                      info.tone === 'expired'
                        ? { color: theme.colors.error, fontWeight: 'bold' }
                        : undefined
                    }
                    onPress={() => setDetailsId(entry.id)}
                    left={(props) => (
                      <List.Icon
                        {...props}
                        icon={info.tone === 'expired' ? 'alert-circle-outline' : 'clock-outline'}
                      />
                    )}
                  />
                );
              })}
            </Surface>
          ) : undefined
        }
        ListEmptyComponent={
          <Text
            variant="bodyLarge"
            style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}
          >
            {search?.trim() ? de.pantry.noMatches(search.trim()) : de.pantry.empty}
          </Text>
        }
        renderSectionHeader={({ section }) => (
          <List.Subheader style={{ backgroundColor: theme.colors.background }}>
            {section.title.toUpperCase()}
          </List.Subheader>
        )}
        renderItem={({ item: entry }) => {
          const info = describeBestBefore(entry.bestBefore);
          return (
            <PantryRow
              name={entry.itemName}
              description={info.text}
              descriptionTone={info.tone}
              status={entry.status}
              onList={entry.onListId !== null}
              onTapStatus={() => onChangeStatus(entry.id, nextPantryStatus(entry.status))}
              onSwipeEmpty={() => onChangeStatus(entry.id, 'empty')}
              onLongPress={() => setDetailsId(entry.id)}
            />
          );
        }}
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
  toolbar: { flexDirection: 'row', alignItems: 'center' },
  expiring: { margin: 12, marginTop: 4, borderRadius: 12, overflow: 'hidden' },
});
