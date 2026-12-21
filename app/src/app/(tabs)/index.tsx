import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Tabs, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  View,
} from 'react-native';
import {
  Button,
  Chip,
  Divider,
  IconButton,
  List,
  Snackbar,
  Surface,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';

import {
  entriesFromParsed,
  parseListText,
  type ListImportEntry,
  type ParsedListItem,
} from '@/domain/listImport';
import { normalizeItemName } from '@/domain/names';
import { suggestUnit } from '@/domain/quantity';
import {
  chunkRows,
  groupByCategory,
  parseQuickInput,
  recentCutoff,
  searchItems,
  topSuggestions,
} from '@/domain/shopping';
import {
  addImportedToList,
  addItemToList,
  addTextToList,
  checkOff,
  getItemContext,
  getQuantityContext,
  removeFromList,
  restoreToList,
  setItemCategory,
  setShoppingNote,
  tapRecentlyBought,
  undoCheckOff,
  undoImport,
  useCategories,
  useOpenShoppingItems,
  useRecentlyBought,
  useSearchableItemsLoaded,
  type Actor,
  type AddResult,
  type CheckOffUndo,
  type ImportUndo,
} from '@/db/shopping';
import { importListWithAi } from '@/lib/ai';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { useMemberColors } from '@/lib/members';
import { clearPendingShare, usePendingShare } from '@/lib/pendingShare';
import { readImage } from '@/lib/sharedImage';
import { rememberUnit, rememberedUnit, useShoppingView, useShowAddedBy } from '@/lib/preferences';
import { pantryStatusColors } from '@/ui/PantryStatusChip';
import { ListImportDialog } from '@/ui/ListImportDialog';
import { QuantityDialog } from '@/ui/QuantityDialog';
import { ShoppingTile } from '@/ui/ShoppingTile';
import { categoryTint } from '@/ui/categoryPalette';
import { SwipeAction } from '@/ui/SwipeAction';
import { TabHeaderTitle } from '@/ui/TabHeaderTitle';
import { TextImportDialog } from '@/ui/TextImportDialog';
import { useSync } from '@/sync/SyncProvider';

/** Ziel des Mengen-Dialogs; `apply` speichert und liefert die Artikel-ID (zum Merken der Einheit). */
type QuantityTarget = {
  itemId: string | null;
  itemName: string;
  categoryName: string | null;
  note: string | null;
  apply: (note: string | null) => string | null;
  /** Nur für Einträge auf der Liste: Kategorie ändern und entfernen. */
  edit?: { shoppingItemId: string; categoryId: string | null };
};

/**
 * Hinweis unten: nach Abhaken bzw. Entfernen mit „Rückgängig“ (`undo` bzw. `restore` =
 * ID des Eintrags), nach Hinzufügen mit „Menge“.
 */
type Notice = {
  text: string;
  undo?: CheckOffUndo;
  restore?: string;
  quantityFor?: string;
  /** Nach einem Import: alles wieder zurücknehmen. */
  importUndo?: ImportUndo;
};

const KEEP_AWAKE_TAG = 'shopping-mode';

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
  const { catalog, loaded: catalogLoaded } = useSearchableItemsLoaded(householdId);
  // Beim Öffnen des Screens festgelegt; ändert sich höchstens einmal am Tag.
  const [cutoff] = useState(() => recentCutoff(new Date()));
  const recent = useRecentlyBought(householdId, cutoff);
  const [recentOpen, setRecentOpen] = useState(false);

  const [text, setText] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const { syncNow } = useSync();
  const [refreshing, setRefreshing] = useState(false);

  // Einkaufsmodus (B10): Display bleibt an, größere Zeilen, Eingabe eingeklappt.
  const [shoppingMode, setShoppingMode] = useState(false);
  const [inputOpen, setInputOpen] = useState(false);
  const showInput = !shoppingMode || inputOpen;
  // Der Modus endet, sobald die Liste verlassen wird (anderer Tab, Einstellungen).
  useFocusEffect(useCallback(() => () => setShoppingMode(false), []));
  useEffect(() => {
    if (!shoppingMode) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return () => void deactivateKeepAwake(KEEP_AWAKE_TAG);
  }, [shoppingMode]);

  function toggleShoppingMode() {
    setShoppingMode((on) => !on);
    setInputOpen(false);
    setText('');
  }

  // Einkaufsliste aus Text: erst Eingabe-Blatt, dann Vorschau mit Haken.
  const [pasting, setPasting] = useState(false);
  // Aus einer anderen App geteilt (ShareDialog): Import-Blatt mit dem Text öffnen, sofort erkennen.
  const sharedForList = usePendingShare('list');
  const [preview, setPreview] = useState<{ entries: ListImportEntry[]; fallback: boolean } | null>(
    null,
  );
  const openItemIds = useMemo(() => new Set(openItems.map((i) => i.itemId)), [openItems]);

  /** Zuerst per KI (Edge Function), ohne Netz oder bei Fehlern mit dem einfachen Parser. */
  async function importText(input: string): Promise<boolean> {
    let parsed: ParsedListItem[];
    let fallback = false;
    try {
      parsed = await importListWithAi(
        { text: input },
        catalog.map((i) => i.name),
      );
    } catch (error) {
      console.warn('KI-Import fehlgeschlagen, einfache Erkennung', error);
      parsed = parseListText(input);
      fallback = true;
    }
    return showPreview(parsed, fallback);
  }

  /** Geteiltes Bild per KI lesen; false, wenn das nicht geht (ohne KI gibt es keinen Rückfall). */
  async function importImage(): Promise<boolean> {
    const image = sharedForList?.image;
    if (!image) return false;
    try {
      const parsed = await importListWithAi(
        { image: await readImage(image) },
        catalog.map((i) => i.name),
      );
      return showPreview(parsed, false);
    } catch (error) {
      console.warn('Bild-Import fehlgeschlagen', error);
      return false;
    }
  }

  /** Vorschau mit Haken öffnen; false, wenn nichts zum Einkaufen erkannt wurde. */
  function showPreview(parsed: ParsedListItem[], fallback: boolean): boolean {
    const entries = entriesFromParsed(parsed, catalog);
    if (entries.length === 0) return false;
    setPasting(false);
    clearPendingShare();
    setPreview({ entries, fallback });
    return true;
  }

  function confirmImport(entries: ListImportEntry[]) {
    setPreview(null);
    const { results, undo } = addImportedToList(actor, entries);
    setNotice({ text: de.shopping.importedCount(results.length), importUndo: undo });
  }

  // Farbpunkt „wer hat’s hinzugefügt“ (B9).
  const [showAddedBy] = useShowAddedBy();
  const memberColors = useMemberColors(
    householdId,
    openItems.flatMap((i) => (i.addedBy ? [i.addedBy] : [])),
  );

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
  const chips = useMemo(
    () =>
      topSuggestions(
        catalog,
        openItems.map((i) => i.itemId),
      ),
    [catalog, openItems],
  );
  // Kacheln: je Bereich Zeilen mit 3 (Einkaufsmodus: 2) Kacheln; Liste: eine Zeile je Eintrag.
  const [view] = useShoppingView();
  const tiles = view === 'tiles';
  const columns = tiles ? (shoppingMode ? 2 : 3) : 1;
  // Bunt nach Bereich: Farbe nach Position der Kategorie im Laden (stabil, auch wenn leer).
  const categoryRank = useMemo(
    () =>
      new Map([...categories].sort((a, b) => a.sortOrder - b.sortOrder).map((c, i) => [c.id, i])),
    [categories],
  );
  const sections = useMemo(
    () =>
      groupByCategory(openItems, categories, de.shopping.other).map((section) => ({
        ...section,
        count: section.data.length,
        data: chunkRows(section.data, columns),
        tint: categoryTint(categoryRank.get(section.key) ?? null, theme.dark),
      })),
    [openItems, categories, columns, categoryRank, theme.dark],
  );

  /** Hinweise an einem Eintrag: „da“ (laut Vorrat zuhause, C1), Herkunft, Farbpunkt der Person. */
  function marksOf(entry: (typeof openItems)[number]) {
    const dotColor = showAddedBy && entry.addedBy ? memberColors[entry.addedBy] : undefined;
    return {
      inPantry: entry.pantryStatus === 'available',
      sourceIcon:
        entry.source === 'pantry'
          ? 'home-outline'
          : entry.source === 'recipe'
            ? 'book-open-variant'
            : null,
      sourceLabel: entry.source === 'pantry' ? de.shopping.fromPantry : de.shopping.fromRecipe,
      dotColor,
      dotLabel: entry.addedBy === actor.userId ? de.shopping.addedByMe : de.shopping.addedByOther,
    };
  }

  function report(result: AddResult | null, quantityChosen = false) {
    setText('');
    if (!result) return;
    const text =
      result.kind === 'alreadyOpen'
        ? result.noteChanged
          ? de.shopping.noteAdded(result.itemName)
          : de.shopping.alreadyOpen(result.itemName)
        : result.createdItem
          ? de.shopping.createdItem(result.itemName, result.categoryName ?? de.shopping.other)
          : de.shopping.added(result.itemName);
    // „Menge“ nur anbieten, wenn sie nicht gerade schon gewählt wurde.
    setNotice(quantityChosen ? { text } : { text, quantityFor: result.shoppingItemId });
  }

  // Mengen-Dialog: für einen Eintrag auf der Liste (Snackbar „Menge“, langes Drücken auf den
  // Eintrag) oder vor dem Hinzufügen (langes Drücken auf Vorschlag oder Chip).
  const [quantity, setQuantity] = useState<QuantityTarget | null>(null);

  function openQuantity(shoppingItemId: string) {
    setNotice(null);
    const ctx = getQuantityContext(shoppingItemId);
    if (!ctx) return;
    setQuantity({
      ...ctx,
      apply: (note) => {
        setShoppingNote(shoppingItemId, note);
        return ctx.itemId;
      },
      edit: { shoppingItemId, categoryId: ctx.categoryId },
    });
  }

  /** Wischen oder „Von der Liste nehmen“: Eintrag weg, Rückgängig im Hinweis. */
  function onRemove(shoppingItemId: string, name: string) {
    if (removeFromList(shoppingItemId)) {
      setNotice({ text: de.shopping.removed(name), restore: shoppingItemId });
    }
  }

  /** Langes Drücken auf einen Vorschlag/Chip: erst Menge wählen, dann hinzufügen. */
  function openQuantityBeforeAdd(itemId: string) {
    Keyboard.dismiss(); // sonst verdeckt die Tastatur die Knöpfe des Dialogs
    const ctx = getItemContext(itemId);
    if (!ctx) return;
    setQuantity({
      ...ctx,
      note: parsed.note,
      apply: (note) => {
        report(addItemToList(actor, itemId, note), true);
        return itemId;
      },
    });
  }

  /** Langes Drücken auf „… neu anlegen“: erst Menge wählen, dann Artikel anlegen. */
  function openQuantityBeforeCreate() {
    Keyboard.dismiss();
    const name = parsed.name;
    setQuantity({
      itemId: null,
      itemName: name,
      categoryName: null,
      note: parsed.note,
      apply: (note) => {
        const result = addTextToList(actor, name, note);
        report(result, true);
        return result?.itemId ?? null;
      },
    });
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

  function onTapRecent(id: string, itemId: string, name: string) {
    tapRecentlyBought(actor, id, itemId);
    setNotice({ text: de.shopping.reopened(name) });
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
      <Tabs.Screen
        options={{
          headerTitle: () => (
            <TabHeaderTitle
              title={de.tabs.shoppingList}
              subtitle={de.shopping.openCount(openItems.length)}
            />
          ),
        }}
      />
      <View style={styles.inputArea}>
        <View style={styles.inputRow}>
          {showInput ? (
            <TextInput
              style={[styles.flex, { backgroundColor: theme.colors.surfaceVariant }]}
              mode="outlined"
              dense
              outlineColor="transparent"
              outlineStyle={styles.inputOutline}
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
              autoFocus={shoppingMode}
            />
          ) : (
            <View style={[styles.flex, styles.modeBar]}>
              <Button icon="plus" mode="outlined" onPress={() => setInputOpen(true)}>
                {de.shopping.showInput}
              </Button>
              <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                {de.shopping.shoppingModeActive}
              </Text>
            </View>
          )}
          {!shoppingMode ? (
            <IconButton
              icon="clipboard-text-outline"
              containerColor={theme.colors.surfaceVariant}
              style={styles.squareButton}
              accessibilityLabel={de.shopping.fromText}
              onPress={() => setPasting(true)}
            />
          ) : null}
          <IconButton
            icon={shoppingMode ? 'cart' : 'cart-outline'}
            containerColor={shoppingMode ? theme.colors.primary : theme.colors.surfaceVariant}
            iconColor={shoppingMode ? theme.colors.onPrimary : undefined}
            style={styles.squareButton}
            accessibilityLabel={
              shoppingMode ? de.shopping.shoppingModeOff : de.shopping.shoppingModeOn
            }
            onPress={toggleShoppingMode}
          />
        </View>
        {parsed.name ? (
          <Surface style={styles.suggestions} elevation={2}>
            {suggestions.map((s) => (
              <List.Item
                key={s.id}
                title={s.name}
                description={parsed.note ?? undefined}
                onPress={() => onPickSuggestion(s.id)}
                onLongPress={() => openQuantityBeforeAdd(s.id)}
                accessibilityHint={de.shopping.addWithQuantityHint}
                left={(props) => <List.Icon {...props} icon="cart-plus" />}
              />
            ))}
            {!hasExactMatch ? (
              <List.Item
                title={de.shopping.addNew(parsed.name)}
                description={parsed.note ?? undefined}
                onPress={() => onSubmit(text)}
                onLongPress={openQuantityBeforeCreate}
                accessibilityHint={de.shopping.addWithQuantityHint}
                left={(props) => <List.Icon {...props} icon="plus-circle-outline" />}
              />
            ) : null}
          </Surface>
        ) : showInput && chips.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            accessibilityLabel={de.shopping.frequentLabel}
            contentContainerStyle={styles.chips}
          >
            {chips.map((c) => (
              <Chip
                key={c.id}
                icon="plus"
                compact
                mode="outlined"
                style={{ backgroundColor: theme.colors.background }}
                onPress={() => onPickSuggestion(c.id)}
                onLongPress={() => openQuantityBeforeAdd(c.id)}
                accessibilityHint={de.shopping.addWithQuantityHint}
              >
                {c.name}
              </Chip>
            ))}
          </ScrollView>
        ) : null}
      </View>

      <SectionList
        sections={sections}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListFooterComponent={
          recent.length > 0 ? (
            <View
              style={[
                styles.recentCard,
                {
                  backgroundColor: theme.colors.elevation.level1,
                  marginHorizontal: tiles ? 0 : 16,
                },
              ]}
            >
              <List.Accordion
                title={de.shopping.recentlyBought(recent.length)}
                style={{ backgroundColor: theme.colors.elevation.level1 }}
                expanded={recentOpen}
                onPress={() => setRecentOpen((v) => !v)}
                left={(props) => <List.Icon {...props} icon="history" />}
              >
                {recent.map((r) => (
                  <List.Item
                    key={r.id}
                    title={r.itemName}
                    titleStyle={[styles.done, { color: theme.colors.onSurfaceVariant }]}
                    onPress={() => onTapRecent(r.id, r.itemId, r.itemName)}
                    accessibilityHint={de.shopping.recentHint}
                    left={(props) => <List.Icon {...props} icon="check-circle-outline" />}
                  />
                ))}
              </List.Accordion>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <Text
            variant="bodyLarge"
            style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}
          >
            {de.shopping.empty}
          </Text>
        }
        renderSectionHeader={({ section }) => (
          <View
            accessibilityRole="header"
            style={[
              styles.sectionHeader,
              // In der Kachelansicht rückt schon die Liste ein.
              { backgroundColor: theme.colors.background, paddingHorizontal: tiles ? 0 : 16 },
            ]}
          >
            <Text
              variant="titleSmall"
              style={[
                styles.sectionTitle,
                { color: section.tint?.fg ?? theme.colors.onSurfaceVariant },
              ]}
            >
              {section.title}
            </Text>
            <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>
              {section.count}
            </Text>
          </View>
        )}
        renderItem={({ item: row, section }) => {
          if (tiles) {
            return (
              <View style={styles.tileRow}>
                {row.map((entry) => {
                  const marks = marksOf(entry);
                  return (
                    <ShoppingTile
                      key={entry.id}
                      name={entry.itemName}
                      note={entry.note}
                      inPantry={marks.inPantry}
                      sourceIcon={marks.sourceIcon}
                      sourceLabel={marks.sourceLabel}
                      dotColor={marks.dotColor}
                      dotLabel={marks.dotLabel}
                      big={shoppingMode}
                      tint={section.tint}
                      onPress={() => onCheckOff(entry.id, entry.itemName)}
                      onLongPress={() => openQuantity(entry.id)}
                      accessibilityHint={`${de.shopping.checkOffHint}. ${de.shopping.editHint}`}
                    />
                  );
                })}
                {/* Leere Plätze, damit die letzte Zeile dieselbe Kachelbreite hat. */}
                {Array.from({ length: columns - row.length }, (_, i) => (
                  <View key={`gap-${i}`} style={styles.flex} />
                ))}
              </View>
            );
          }
          const entry = row[0];
          const { inPantry, sourceIcon, sourceLabel, dotColor, dotLabel } = marksOf(entry);
          const inPantryColors = pantryStatusColors('available', theme.dark);
          return (
            <SwipeAction
              label={de.shopping.swipeRemove}
              onSwipe={() => onRemove(entry.id, entry.itemName)}
            >
              <List.Item
                // Kompakt: Menge in derselben Zeile; im Einkaufsmodus groß und zweizeilig.
                title={
                  shoppingMode || !entry.note ? (
                    entry.itemName
                  ) : (
                    <Text variant="bodyLarge">
                      {entry.itemName}
                      <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                        {`  ${entry.note}`}
                      </Text>
                    </Text>
                  )
                }
                description={shoppingMode ? (entry.note ?? undefined) : undefined}
                // Deckend, damit die rote Wisch-Fläche erst beim Wischen sichtbar wird.
                style={[
                  { backgroundColor: theme.colors.background },
                  shoppingMode ? styles.bigRow : styles.compactRow,
                ]}
                titleStyle={shoppingMode ? styles.bigTitle : undefined}
                descriptionStyle={shoppingMode ? styles.bigDescription : undefined}
                onPress={() => onCheckOff(entry.id, entry.itemName)}
                onLongPress={() => openQuantity(entry.id)}
                accessibilityHint={`${de.shopping.checkOffHint}. ${de.shopping.editHint}. ${de.shopping.swipeHint}`}
                left={(props) => <List.Icon {...props} icon="checkbox-blank-circle-outline" />}
                right={() =>
                  sourceIcon || dotColor || inPantry ? (
                    <View style={styles.marks}>
                      {inPantry ? (
                        <Text
                          variant="labelMedium"
                          accessibilityLabel={de.shopping.inPantryLabel}
                          style={[
                            styles.inPantry,
                            { backgroundColor: inPantryColors.bg, color: inPantryColors.fg },
                          ]}
                        >
                          {de.shopping.inPantry}
                        </Text>
                      ) : null}
                      {sourceIcon ? (
                        <View accessible accessibilityLabel={sourceLabel}>
                          <List.Icon icon={sourceIcon} color={theme.colors.onSurfaceVariant} />
                        </View>
                      ) : null}
                      {dotColor ? (
                        <View
                          style={[styles.dot, { backgroundColor: dotColor }]}
                          accessibilityLabel={dotLabel}
                        />
                      ) : null}
                    </View>
                  ) : null
                }
              />
            </SwipeAction>
          );
        }}
        keyExtractor={(row) => row[0].id}
        ItemSeparatorComponent={tiles ? () => <View style={styles.tileGap} /> : Divider}
        contentContainerStyle={
          sections.length === 0 ? styles.emptyContainer : tiles ? styles.tileList : undefined
        }
        stickySectionHeadersEnabled
      />

      <Snackbar
        visible={notice !== null}
        onDismiss={() => setNotice(null)}
        // Nach einem Import länger: Zeit, die Liste kurz anzuschauen.
        duration={notice?.importUndo ? 10000 : 5000}
        action={
          notice?.importUndo
            ? {
                label: de.shopping.undo,
                onPress: () => {
                  if (notice.importUndo) undoImport(notice.importUndo);
                },
              }
            : notice?.undo || notice?.restore
              ? {
                  label: de.shopping.undo,
                  onPress: () => {
                    if (notice.undo) undoCheckOff(notice.undo);
                    if (notice.restore) restoreToList(notice.restore);
                  },
                }
              : notice?.quantityFor
                ? {
                    label: de.shopping.quantityAction,
                    onPress: () => {
                      if (notice.quantityFor) openQuantity(notice.quantityFor);
                    },
                  }
                : undefined
        }
      >
        {notice?.text}
      </Snackbar>

      {pasting || sharedForList ? (
        <TextImportDialog
          key={sharedForList ? 'shared' : 'manual'}
          initialText={sharedForList?.image ? undefined : sharedForList?.text}
          image={sharedForList?.image ?? undefined}
          onImportImage={importImage}
          ready={catalogLoaded}
          texts={{
            title: de.shopping.fromTextTitle,
            imageTitle: de.shopping.fromImageTitle,
            hint: de.shopping.fromTextHint,
            label: de.shopping.fromTextLabel,
            busy: de.shopping.fromTextBusy,
            imageBusy: de.shopping.fromImageBusy,
            imageFailed: de.shopping.fromImageFailed,
            nothing: de.shopping.fromTextNothing,
            apply: de.shopping.fromTextApply,
            cancel: de.shopping.cancel,
          }}
          onImport={importText}
          onDismiss={() => {
            setPasting(false);
            clearPendingShare();
          }}
        />
      ) : null}
      {preview ? (
        <ListImportDialog
          entries={preview.entries}
          openItemIds={openItemIds}
          fallback={preview.fallback}
          onConfirm={confirmImport}
          onDismiss={() => setPreview(null)}
        />
      ) : null}

      {quantity ? (
        <QuantityDialog
          key={quantity.itemId ?? quantity.itemName}
          itemName={quantity.itemName}
          note={quantity.note}
          suggestedUnit={suggestUnit(
            quantity.itemName,
            quantity.categoryName,
            quantity.itemId ? rememberedUnit(quantity.itemId) : null,
          )}
          onDismiss={() => setQuantity(null)}
          onSave={(note, unit) => {
            const itemId = quantity.apply(note);
            if (itemId && unit) rememberUnit(itemId, unit);
            setQuantity(null);
          }}
          edit={
            quantity.edit && quantity.itemId
              ? {
                  categories,
                  categoryId: quantity.edit.categoryId,
                  onCategory: (categoryId) => {
                    if (quantity.itemId) setItemCategory(quantity.itemId, categoryId);
                  },
                  onRemove: () => {
                    const { shoppingItemId } = quantity.edit ?? {};
                    setQuantity(null);
                    if (shoppingItemId) onRemove(shoppingItemId, quantity.itemName);
                  },
                }
              : undefined
          }
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inputArea: { padding: 16, paddingBottom: 4, gap: 8, zIndex: 1 },
  inputOutline: { borderRadius: 12 },
  squareButton: { borderRadius: 12, width: 48, height: 48, margin: 0 },
  suggestions: { borderRadius: 12, overflow: 'hidden' },
  chips: { gap: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modeBar: { gap: 4 },
  marks: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  inPantry: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
    fontWeight: '600',
  },
  bigRow: { paddingVertical: 14 },
  compactRow: { paddingVertical: 0 },
  tileList: { paddingHorizontal: 16, paddingBottom: 16 },
  tileRow: { flexDirection: 'row', gap: 8 },
  tileGap: { height: 8 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionTitle: { fontWeight: '700' },
  recentCard: { borderRadius: 16, overflow: 'hidden', marginTop: 16 },
  bigTitle: { fontSize: 22 },
  bigDescription: { fontSize: 16 },
  done: { textDecorationLine: 'line-through' },
  emptyContainer: { flexGrow: 1, justifyContent: 'center' },
  empty: { textAlign: 'center', padding: 24 },
});
