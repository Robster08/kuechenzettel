import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Checkbox,
  HelperText,
  IconButton,
  List,
  Surface,
  Text,
  useTheme,
} from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { boughtAround, knownReceiptNames, saveReceipt } from '@/db/receipts';
import { useSearchableItemsLoaded } from '@/db/shopping';
import type { Receipt } from '@/domain/receipt';
import {
  matchReceipt,
  notOnReceipt,
  purchasesFromEntries,
  type BoughtItem,
  type ReceiptEntry,
} from '@/domain/receiptMatch';
import { matchReceiptWithAi } from '@/lib/ai';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { takePendingShare } from '@/lib/pendingShare';
import { readReceipt } from '@/lib/receiptFile';
import { ReceiptEntryDialog } from '@/ui/ReceiptEntryDialog';

type State =
  | { step: 'loading' }
  | { step: 'failed' }
  | { step: 'saved'; count: number }
  | { step: 'review'; receipt: Receipt; bought: BoughtItem[]; withoutAi: boolean };

type Row =
  | { kind: 'entry'; key: string; entry: ReceiptEntry }
  | { kind: 'missing'; key: string; item: BoughtItem };

/**
 * Kassenbon abgleichen: PDF lesen (auf dem Gerät), Namen zuordnen (frühere Bons, sonst KI), dann
 * prüfen. Drei Abschnitte: abgehakt und auf dem Bon, nur auf dem Bon, abgehakt aber nicht auf dem
 * Bon. Gespeichert wird erst mit „Übernehmen“.
 */
export default function ReceiptScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { household } = useHousehold();
  const householdId = household?.id ?? '';
  const { catalog, loaded } = useSearchableItemsLoaded(householdId);

  const [shared] = useState(() => takePendingShare('receipt'));
  const [state, setState] = useState<State>({ step: 'loading' });
  const [entries, setEntries] = useState<ReceiptEntry[]>([]);
  const [putBack, setPutBack] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<ReceiptEntry | null>(null);

  // Einmal auswerten, sobald der Katalog geladen ist.
  const started = useRef(false);
  useEffect(() => {
    if (!loaded || started.current) return;
    started.current = true;
    void (async () => {
      const receipt = shared?.pdfUri ? await readReceipt(shared.pdfUri) : null;
      if (!receipt) return setState({ step: 'failed' });
      const known = knownReceiptNames(householdId);
      const unknown = receipt.lines.map((l) => l.receiptName).filter((n) => !known.has(n));
      // Beim zweiten Bon kennt die App das meiste schon; die KI bekommt nur, was neu ist.
      const { guesses, complete } = await matchReceiptWithAi(
        unknown,
        catalog.map((i) => i.name),
      );
      setEntries(matchReceipt(receipt.lines, catalog, known, guesses));
      setState({
        step: 'review',
        receipt,
        bought: boughtAround(householdId, receipt.purchasedAt),
        withoutAi: !complete,
      });
    })();
  }, [loaded, shared, householdId, catalog]);

  const bought = state.step === 'review' ? state.bought : null;
  const missing = useMemo(() => (bought ? notOnReceipt(entries, bought) : []), [entries, bought]);
  const sections = useMemo(() => {
    const boughtIds = new Set(bought?.map((b) => b.itemId));
    const rows = entries.map((entry): Row => ({ kind: 'entry', key: entry.receiptName, entry }));
    // Fragliche Zeilen bleiben auch mit Haken oben stehen, damit beim Antippen nichts springt.
    const isUnclear = (r: Row) => r.kind === 'entry' && (!r.entry.name || !!r.entry.doubtful);
    const isBought = (r: Row) =>
      r.kind === 'entry' && r.entry.itemId !== null && boughtIds.has(r.entry.itemId);
    return [
      {
        title: de.receipt.sectionUnclear,
        hint: de.receipt.hintUnclear,
        data: rows.filter(isUnclear),
      },
      {
        title: de.receipt.sectionChecked,
        hint: null,
        data: rows.filter((r) => !isUnclear(r) && isBought(r)),
      },
      {
        title: de.receipt.sectionExtra,
        hint: de.receipt.hintExtra,
        data: rows.filter((r) => !isUnclear(r) && !isBought(r)),
      },
      {
        title: de.receipt.sectionMissing,
        hint: de.receipt.hintMissing,
        data: missing.map((item): Row => ({ kind: 'missing', key: item.purchaseId, item })),
      },
    ].filter((s) => s.data.length > 0);
  }, [entries, bought, missing]);

  if (state.step === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator />
        <Text variant="bodyMedium" style={styles.message}>
          {de.receipt.loading}
        </Text>
      </View>
    );
  }
  if (state.step === 'failed' || state.step === 'saved') {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.background }]}>
        <Text variant="bodyLarge" style={styles.message}>
          {state.step === 'failed' ? de.receipt.failed : de.receipt.saved(state.count)}
        </Text>
        <Button mode="contained" onPress={() => router.dismissTo('/')}>
          {de.receipt.toList}
        </Button>
      </View>
    );
  }

  const { receipt, withoutAi } = state;
  const purchases = purchasesFromEntries(entries);
  const returned = missing.filter((m) => putBack.has(m.purchaseId));
  const count = purchases.length + returned.length;

  function change(receiptName: string, changes: Partial<ReceiptEntry>) {
    setEntries((all) => all.map((e) => (e.receiptName === receiptName ? { ...e, ...changes } : e)));
  }

  function togglePutBack(id: string) {
    setPutBack((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function save() {
    saveReceipt(
      { householdId, userId: session?.user.id ?? '' },
      receipt.purchasedAt,
      purchases,
      returned,
    );
    setState({ step: 'saved', count });
  }

  function renderRow({ item: row }: { item: Row }) {
    if (row.kind === 'missing') {
      const checked = putBack.has(row.key);
      return (
        <List.Item
          title={row.item.itemName}
          onPress={() => togglePutBack(row.key)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          left={() => (
            <Checkbox.Android
              status={checked ? 'checked' : 'unchecked'}
              onPress={() => togglePutBack(row.key)}
            />
          )}
        />
      );
    }
    const { entry } = row;
    const toggle = () =>
      entry.name ? change(entry.receiptName, { selected: !entry.selected }) : setEditing(entry);
    return (
      <List.Item
        title={entry.name || entry.receiptName}
        description={[
          entry.quantity,
          entry.name ? entry.receiptName : null,
          entry.name && !entry.itemId ? de.receipt.newItem : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        onPress={toggle}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: entry.selected }}
        left={() => (
          <Checkbox.Android status={entry.selected ? 'checked' : 'unchecked'} onPress={toggle} />
        )}
        right={() => (
          <IconButton
            icon="pencil-outline"
            size={20}
            accessibilityLabel={de.receipt.edit(entry.name || entry.receiptName)}
            onPress={() => setEditing(entry)}
          />
        )}
      />
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <SectionList
        sections={sections}
        keyExtractor={(row) => row.key}
        renderItem={renderRow}
        renderSectionHeader={({ section }) => (
          <View style={styles.header}>
            <Text variant="titleMedium">{`${section.title} (${section.data.length})`}</Text>
            {section.hint ? (
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {section.hint}
              </Text>
            ) : null}
          </View>
        )}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text variant="bodyMedium">
              {de.receipt.summary(
                new Date(receipt.purchasedAt).toLocaleDateString('de-DE'),
                receipt.lines.length,
              )}
            </Text>
            {receipt.complete ? null : (
              <HelperText type="error" padding="none">
                {de.receipt.incomplete}
              </HelperText>
            )}
            {withoutAi ? (
              <HelperText type="info" padding="none">
                {de.receipt.withoutAi}
              </HelperText>
            ) : null}
          </View>
        }
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
      />
      <Surface elevation={2} style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Button mode="contained" disabled={count === 0} onPress={save}>
          {de.receipt.confirm(count)}
        </Button>
      </Surface>
      {editing ? (
        <ReceiptEntryDialog
          entry={editing}
          catalog={catalog}
          onSave={(changes) => {
            change(editing.receiptName, { ...changes, selected: true });
            setEditing(null);
          }}
          onDismiss={() => setEditing(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  message: { textAlign: 'center' },
  list: { paddingBottom: 16 },
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4, gap: 2 },
  footer: { paddingHorizontal: 16, paddingTop: 12 },
});
