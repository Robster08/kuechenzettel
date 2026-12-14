import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { Divider, List, Snackbar, Surface, Text, TextInput, useTheme } from 'react-native-paper';

import { normalizeItemName } from '@/domain/names';
import { groupByCategory, parseQuickInput, searchItems } from '@/domain/shopping';
import {
  addItemToList,
  addTextToList,
  checkOff,
  undoCheckOff,
  useCategories,
  useOpenShoppingItems,
  useSearchableItems,
  type Actor,
  type AddResult,
  type CheckOffUndo,
} from '@/db/shopping';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { useSync } from '@/sync/SyncProvider';

type Notice = { text: string; undo?: CheckOffUndo };

/**
 * Einkaufsliste: oben die Schnell-Eingabe mit Vorschlägen, darunter die offenen Einträge
 * nach Ladenbereichen. Alles liest und schreibt nur die lokale Datenbank – funktioniert offline.
 */
export default function ShoppingListScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { household } = useHousehold();
  const householdId = household?.id ?? '';
  const actor: Actor = { householdId, userId: session?.user.id ?? '' };

  const openItems = useOpenShoppingItems(householdId);
  const categories = useCategories(householdId);
  const catalog = useSearchableItems(householdId);

  const [text, setText] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const { syncNow } = useSync();
  const [refreshing, setRefreshing] = useState(false);

  /** Wischen nach unten: sofort senden und abholen. */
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
    () => groupByCategory(openItems, categories, de.shopping.other),
    [openItems, categories],
  );

  function report(result: AddResult | null) {
    setText('');
    if (!result) return;
    if (result.kind === 'alreadyOpen') {
      setNotice({
        text: result.noteChanged
          ? de.shopping.noteAdded(result.itemName)
          : de.shopping.alreadyOpen(result.itemName),
      });
    } else if (result.createdItem) {
      setNotice({ text: de.shopping.createdItem(result.itemName, de.shopping.other) });
    }
  }

  /**
   * Enter übergibt den Text aus dem Eingabefeld selbst: Bei schnellem Tippen kann der
   * React-Zustand noch hinterherhinken, das Ereignis hat immer den vollständigen Text.
   */
  function onSubmit(input: string) {
    if (!input.trim()) return;
    report(addTextToList(actor, input));
  }

  function onPickSuggestion(itemId: string) {
    report(addItemToList(actor, itemId, parsed.note));
  }

  function onCheckOff(id: string, name: string) {
    const undo = checkOff(actor, id);
    if (undo) setNotice({ text: de.shopping.checkedOff(name), undo });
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
          placeholder={de.shopping.inputPlaceholder}
          value={text}
          onChangeText={setText}
          onSubmitEditing={(e) => onSubmit(e.nativeEvent.text)}
          // Enter fügt hinzu, ohne die Tastatur zu schließen – nächster Artikel direkt hinterher.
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
                description={parsed.note ?? undefined}
                onPress={() => onPickSuggestion(s.id)}
                left={(props) => <List.Icon {...props} icon="cart-plus" />}
              />
            ))}
            {!hasExactMatch ? (
              <List.Item
                title={de.shopping.addNew(parsed.name)}
                description={parsed.note ?? undefined}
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
            {de.shopping.empty}
          </Text>
        }
        renderSectionHeader={({ section }) => (
          <List.Subheader style={{ backgroundColor: theme.colors.background }}>
            {section.title.toUpperCase()}
          </List.Subheader>
        )}
        renderItem={({ item: entry }) => (
          <List.Item
            title={entry.itemName}
            description={entry.note ?? undefined}
            onPress={() => onCheckOff(entry.id, entry.itemName)}
            accessibilityHint={de.shopping.checkOffHint}
            left={(props) => <List.Icon {...props} icon="checkbox-blank-circle-outline" />}
          />
        )}
        ItemSeparatorComponent={Divider}
        stickySectionHeadersEnabled
      />

      <Snackbar
        visible={notice !== null}
        onDismiss={() => setNotice(null)}
        duration={5000}
        action={
          notice?.undo
            ? {
                label: de.shopping.undo,
                onPress: () => {
                  if (notice.undo) undoCheckOff(notice.undo);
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
