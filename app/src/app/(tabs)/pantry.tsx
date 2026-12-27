import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  Button,
  Divider,
  Icon,
  IconButton,
  List,
  Searchbar,
  SegmentedButtons,
  Snackbar,
  Surface,
  Text,
  TextInput,
  TouchableRipple,
  useTheme,
} from 'react-native-paper';

import { normalizeItemName } from '@/domain/names';
import {
  daysUntil,
  entriesOfCount,
  expiringEntries,
  entryExpiry,
  filterPantry,
  formatBestBefore,
  groupByLocation,
  groupByStatus,
  nextPantryStatus,
  pantryCounts,
  visiblePantry,
  type PantryFilter,
} from '@/domain/pantry';
import { recipesForExpiring } from '@/domain/recipes';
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
} from '@/db/pantry';
import { useRecipes } from '@/db/recipes';
import { useSearchableItems, type Actor } from '@/db/shopping';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { useExpiryDays, usePantryGrouping, type PantryGrouping } from '@/lib/preferences';
import { CookWithDialog } from '@/ui/CookWithDialog';
import { useLastPurchase } from '@/db/receipts';
import { PantryDetailDialog } from '@/ui/PantryDetailDialog';
import { PantryRow } from '@/ui/PantryRow';
import { useSync } from '@/sync/SyncProvider';

/** Hinweis unten, evtl. mit „Rückgängig“ und „Nicht nachkaufen“ (`restock`: für diesen Artikel). */
type Notice = {
  text: string;
  undo?: () => void;
  restock?: { itemId: string; itemName: string };
};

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
  // Angetippte Kennzahl; „geführt“ = kein Filter.
  const [filter, setFilter] = useState<PantryFilter>('tracked');
  const [notice, setNotice] = useState<Notice | null>(null);
  // Offene Detailansicht: nur die Id merken, der Eintrag selbst kommt live aus der Datenbank.
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const details = entries.find((e) => e.id === detailsId) ?? null;
  const lastPurchase = useLastPurchase(householdId, details?.itemId ?? '');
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
  // Aufgebrauchtes, das nicht nachgekauft wird, zeigt nur die Suche.
  const visible = useMemo(() => visiblePantry(entries), [entries]);
  // Die Suche geht immer über den ganzen Vorrat, auch bei gewählter Kennzahl.
  const filtered = search?.trim()
    ? filterPantry(entries, search)
    : entriesOfCount(visible, filter, today, expiryDays);
  const sections =
    grouping === 'status'
      ? groupByStatus(filtered, de.pantry.statusGroups)
      : groupByLocation(filtered, locations, de.pantry.noLocation);
  // Beim Suchen kein Ablauf-Hinweis und keine Kennzahlen – dann zählt nur, was zum Suchtext passt.
  const searching = !!search?.trim();
  const expiring = searching ? [] : expiringEntries(entries, today, expiryDays);
  const showHeader = visible.length > 0 && !searching;
  const counts = pantryCounts(visible, today, expiryDays);
  const emptyText = search?.trim()
    ? de.pantry.noMatches(search.trim())
    : filter !== 'tracked' && visible.length > 0
      ? de.pantry.noneOfCount[filter]
      : de.pantry.empty;
  const recipes = useRecipes(householdId);
  // Rezepte, die bald Ablaufendes verbrauchen (billig genug für jedes Rendern).
  const cookWith = recipesForExpiring(recipes, expiring);
  const [cookWithOpen, setCookWithOpen] = useState(false);
  const card = theme.colors.elevation.level1;

  /** MHD-Text und Hervorhebung einer Zeile (leere Einträge: kein MHD, es ist ja nichts mehr da). */
  function describeBestBefore(entry: { status: PantryStatus; bestBefore: string | null }) {
    const { bestBefore } = entry;
    if (!bestBefore || entry.status === 'empty') return { text: undefined, tone: undefined };
    const date = formatBestBefore(bestBefore, today);
    const state = entryExpiry(entry, today, expiryDays);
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

  /**
   * Status setzen, mit Rückgängig, sobald sich mehr ändert als der Chip: Der Artikel landet auf der
   * Liste (dann auch „Nicht nachkaufen“), fliegt runter oder verschwindet als aufgebraucht.
   */
  function onChangeStatus(
    entry: { id: string; autoAddToList: boolean; onListId: string | null },
    status: PantryStatus,
  ) {
    const change = changePantryStatus(actor, entry.id, status);
    if (!change) return setNotice(null);
    const { itemId, itemName, list } = change;
    const undo = () => undoPantryChange(change);
    const restock = { itemId, itemName };
    if (list.kind === 'add') {
      setNotice({ text: de.pantry.putOnList(itemName), undo, restock });
    } else if (list.kind === 'remove') {
      setNotice({ text: de.pantry.takenOffList(itemName), undo });
    } else if (status === 'empty' && !entry.autoAddToList) {
      setNotice({ text: de.pantry.usedUp(itemName), undo });
    } else if (status === 'empty' && entry.onListId !== null) {
      // Meist schon bei „knapp“ auf die Liste gekommen.
      setNotice({ text: de.pantry.stillOnList(itemName), undo, restock });
    } else {
      setNotice(null);
    }
  }

  function onDontRestock({ itemId, itemName }: { itemId: string; itemName: string }) {
    setAutoAddToList(actor, itemId, false);
    setNotice({
      text: de.pantry.notRestocked(itemName),
      undo: () => setAutoAddToList(actor, itemId, true),
    });
  }

  function onUntrack(itemId: string, itemName: string) {
    setDetailsId(null);
    setTrackInPantry(itemId, false);
    setNotice({ text: de.pantry.untracked(itemName), undo: () => setTrackInPantry(itemId, true) });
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
          style={{ backgroundColor: theme.colors.surfaceVariant }}
          outlineColor="transparent"
          outlineStyle={styles.inputOutline}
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
            // Gewählte Gruppierung in der Markenfarbe (redesign.md, R3).
            theme={{
              colors: {
                secondaryContainer: theme.colors.primaryContainer,
                onSecondaryContainer: theme.colors.onPrimaryContainer,
              },
            }}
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
            containerColor={
              search === null ? theme.colors.surfaceVariant : theme.colors.primaryContainer
            }
            style={styles.squareButton}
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
        contentContainerStyle={
          sections.length === 0 && !showHeader ? styles.emptyContainer : undefined
        }
        ListHeaderComponent={
          showHeader ? (
            <View style={styles.header}>
              <View style={styles.counts}>
                {(['tracked', 'expiring', 'short'] as const).map((key) => {
                  const selected = filter === key;
                  const warn = key !== 'tracked' && counts[key] > 0;
                  const label = de.pantry.counts[key];
                  const onSelected = selected ? theme.colors.onPrimaryContainer : null;
                  return (
                    <TouchableRipple
                      key={key}
                      borderless
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={de.pantry.countLabel(counts[key], label)}
                      accessibilityHint={
                        key === 'tracked' ? de.pantry.countHint.tracked : de.pantry.countHint.other
                      }
                      // Nochmal tippen hebt den Filter auf.
                      onPress={() => setFilter(selected ? 'tracked' : key)}
                      style={[
                        styles.count,
                        { backgroundColor: selected ? theme.colors.primaryContainer : card },
                      ]}
                    >
                      <View>
                        <Text
                          variant="headlineSmall"
                          style={[
                            styles.countNumber,
                            {
                              color:
                                onSelected ??
                                (warn ? theme.colors.tertiary : theme.colors.onSurface),
                            },
                          ]}
                        >
                          {counts[key]}
                        </Text>
                        <Text
                          variant="bodySmall"
                          numberOfLines={1}
                          style={{ color: onSelected ?? theme.colors.onSurfaceVariant }}
                        >
                          {label}
                        </Text>
                      </View>
                    </TouchableRipple>
                  );
                })}
              </View>
              {/* Gefiltert steht die Liste direkt unter den Kennzahlen. */}
              {filter === 'tracked' && expiring.length > 0 ? (
                <View
                  style={[
                    styles.expiring,
                    { backgroundColor: card, borderColor: theme.colors.tertiaryContainer },
                  ]}
                >
                  <View
                    accessible
                    accessibilityRole="header"
                    accessibilityLabel={de.pantry.expiringLabel(expiring.length)}
                    style={styles.expiringTitle}
                  >
                    <Icon source="clock-alert-outline" size={20} color={theme.colors.tertiary} />
                    <Text
                      variant="titleSmall"
                      style={[styles.bold, { color: theme.colors.tertiary }]}
                    >
                      {de.pantry.expiringTitle}
                    </Text>
                  </View>
                  {expiring.map((entry) => {
                    const info = describeBestBefore(entry);
                    const color =
                      info.tone === 'expired' ? theme.colors.error : theme.colors.tertiary;
                    return (
                      <List.Item
                        key={entry.id}
                        title={entry.itemName}
                        style={styles.expiringRow}
                        onPress={() => setDetailsId(entry.id)}
                        left={(props) => (
                          <List.Icon
                            {...props}
                            icon={
                              info.tone === 'expired' ? 'alert-circle-outline' : 'clock-outline'
                            }
                          />
                        )}
                        right={() => (
                          <View style={styles.expiringRight}>
                            <Text variant="bodySmall" style={[styles.bold, { color }]}>
                              {info.text}
                            </Text>
                            <Icon
                              source="chevron-right"
                              size={20}
                              color={theme.colors.onSurfaceVariant}
                            />
                          </View>
                        )}
                      />
                    );
                  })}
                  <View style={styles.cookWithRow}>
                    {cookWith.length > 0 ? (
                      <Button
                        mode="text"
                        icon="silverware-fork-knife"
                        onPress={() => setCookWithOpen(true)}
                      >
                        {de.pantry.cookWith.button(cookWith.length)}
                      </Button>
                    ) : null}
                    <Button mode="text" icon="creation" onPress={() => router.push('/suggest')}>
                      {de.suggest.ideas}
                    </Button>
                  </View>
                </View>
              ) : null}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <Text
            variant="bodyLarge"
            style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}
          >
            {emptyText}
          </Text>
        }
        renderSectionHeader={({ section }) => (
          <View
            accessibilityRole="header"
            style={[styles.sectionHeader, { backgroundColor: theme.colors.background }]}
          >
            <Text variant="titleSmall" style={styles.bold}>
              {section.title}
            </Text>
            <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>
              {section.data.length}
            </Text>
          </View>
        )}
        renderSectionFooter={() => <View style={styles.sectionGap} />}
        renderItem={({ item: entry, index, section }) => {
          const info = describeBestBefore(entry);
          // Jede Gruppe als Karte: erste und letzte Zeile runden die Ecken.
          return (
            <View
              style={[
                styles.cardRow,
                index === 0 && styles.cardTop,
                index === section.data.length - 1 && styles.cardBottom,
              ]}
            >
              <PantryRow
                background={card}
                name={entry.itemName}
                description={info.text}
                descriptionTone={info.tone}
                status={entry.status}
                onList={entry.onListId !== null}
                onTapStatus={() => onChangeStatus(entry, nextPantryStatus(entry.status))}
                onSwipeEmpty={() => onChangeStatus(entry, 'empty')}
                onLongPress={() => setDetailsId(entry.id)}
              />
            </View>
          );
        }}
        ItemSeparatorComponent={() => (
          <View style={[styles.cardRow, { backgroundColor: card }]}>
            <Divider style={styles.cardDivider} />
          </View>
        )}
        stickySectionHeadersEnabled
      />

      {cookWithOpen && cookWith.length > 0 ? (
        <CookWithDialog
          recipes={cookWith}
          onOpen={(id) => {
            setCookWithOpen(false);
            router.push({ pathname: '/recipe/[id]', params: { id } });
          }}
          onDismiss={() => setCookWithOpen(false)}
        />
      ) : null}

      {details ? (
        <PantryDetailDialog
          key={details.id}
          entry={details}
          lastPurchase={lastPurchase}
          locations={locations}
          today={today}
          onLocation={(locationId) => setPantryLocation(details.id, locationId)}
          onBestBefore={(bestBefore) => setPantryBestBefore(details.id, bestBefore)}
          onAutoAddToList={(value) => setAutoAddToList(actor, details.itemId, value)}
          onUntrack={() => onUntrack(details.itemId, details.itemName)}
          onDismiss={() => setDetailsId(null)}
        />
      ) : null}

      <Snackbar
        visible={notice !== null}
        onDismiss={() => setNotice(null)}
        duration={5000}
        action={notice?.undo ? { label: de.pantry.undo, onPress: notice.undo } : undefined}
      >
        {notice?.restock ? (
          <View>
            <Text variant="bodyMedium" style={{ color: theme.colors.inverseOnSurface }}>
              {notice.text}
            </Text>
            <Button
              compact
              mode="text"
              textColor={theme.colors.inversePrimary}
              style={styles.noticeButton}
              onPress={() => notice.restock && onDontRestock(notice.restock)}
            >
              {de.pantry.dontRestock}
            </Button>
          </View>
        ) : (
          notice?.text
        )}
      </Snackbar>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inputArea: { padding: 16, paddingBottom: 8, gap: 8, zIndex: 1 },
  inputOutline: { borderRadius: 12 },
  squareButton: { borderRadius: 12, width: 48, height: 48, margin: 0 },
  bold: { fontWeight: '700' },
  header: { paddingHorizontal: 16, gap: 12, paddingBottom: 4 },
  counts: { flexDirection: 'row', gap: 8 },
  count: { flex: 1, borderRadius: 12, padding: 12 },
  countNumber: { fontWeight: '700' },
  expiringTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    paddingBottom: 0,
  },
  expiringRow: { paddingVertical: 2 },
  cookWithRow: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: 4, marginBottom: 4 },
  expiringRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionGap: { height: 4 },
  cardRow: { marginHorizontal: 16, overflow: 'hidden' },
  cardTop: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  cardBottom: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  cardDivider: { marginHorizontal: 16 },
  suggestions: { borderRadius: 12, overflow: 'hidden' },
  emptyContainer: { flexGrow: 1, justifyContent: 'center' },
  empty: { textAlign: 'center', padding: 24 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeButton: { alignSelf: 'flex-start', marginLeft: -8 },
  expiring: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
});
