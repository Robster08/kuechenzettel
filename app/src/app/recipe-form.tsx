import { router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
  Chip,
  HelperText,
  IconButton,
  List,
  Surface,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';

import { loadRecipeDraft, saveRecipe } from '@/db/recipes';
import { useSearchableItemsLoaded } from '@/db/shopping';
import { newId } from '@/domain/ids';
import { displayItemName, normalizeItemName } from '@/domain/names';
import {
  checkRecipe,
  emptyDraft,
  hasIngredient,
  moveInList,
  type DraftIngredient,
  type RecipeDraft,
  type RecipeProblem,
} from '@/domain/recipes';
import { RECIPE_CATEGORIES, toggleCategory } from '@/domain/recipeCategories';
import { isEmptyRecipe } from '@/domain/recipeImport';
import { draftFromParsed, parseRecipeText, type ParsedRecipe } from '@/domain/recipeText';
import { isGermanPage, pageText, recipeAsText, recipeFromHtml } from '@/domain/recipeLink';
import { pageLink, withSource } from '@/domain/sharedText';
import { parseQuickInput, searchItems } from '@/domain/shopping';
import { importRecipeWithAi } from '@/lib/ai';
import { fetchRecipePage } from '@/lib/recipeLink';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { takePendingRecipe } from '@/lib/pendingRecipe';
import { takePendingShare } from '@/lib/pendingShare';
import { readImage } from '@/lib/sharedImage';
import { choiceChipProps } from '@/ui/choiceChip';
import { TextImportDialog } from '@/ui/TextImportDialog';

/**
 * Rezept anlegen oder bearbeiten (D1, Flow 6 in docs/ux-flows.md). Ohne `id` ein neues Rezept.
 * Zutaten kommen über dieselbe Eingabe mit Vorschlägen wie in der Liste („Hackfleisch 500 g“
 * → Artikel + Menge); unbekannte Zutaten werden beim Speichern als Artikel angelegt. Schritte
 * mit Pfeilen umsortieren. Gespeichert wird erst mit „Speichern“, ungespeicherte Änderungen
 * fragen beim Verlassen nach. Ein neues, noch leeres Rezept lässt sich aus eingefügtem Text
 * vorausfüllen (M3b): per KI, ohne Netz mit dem einfachen Parser; Zutaten, die als neue
 * Artikel angelegt würden, tragen „neu“.
 */
export default function RecipeFormScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const recipeId = id ?? null;
  const { household } = useHousehold();
  const householdId = household?.id ?? '';
  const { catalog, loaded: catalogLoaded } = useSearchableItemsLoaded(householdId);

  // Einmal laden; danach gehört der Entwurf dem Formular.
  const [initial] = useState<RecipeDraft>(
    () => (recipeId ? loadRecipeDraft(recipeId) : null) ?? emptyDraft(),
  );
  // Geteilt (ShareDialog öffnet das Formular dafür neu): Link als Quelle in die Notizen,
  // Text gleich erkennen; bei nur einem Link wird die Seite abgerufen (Import aus Link).
  const [sharedContent] = useState(() => (recipeId ? null : takePendingShare('recipe')));
  // Vorschlag aus „Was koche ich?“ (K2): wird übernommen, sobald der Katalog geladen ist.
  const [suggested] = useState(() => (recipeId || sharedContent ? null : takePendingRecipe()));
  const sharedUrl = sharedContent?.url ?? null;
  const sharedImage = sharedContent?.image ?? null;
  const sharedText =
    sharedContent && !sharedImage
      ? sharedContent.linkOnly
        ? (sharedUrl ?? undefined)
        : sharedContent.text
      : undefined;
  const [draft, setDraft] = useState<RecipeDraft>(() =>
    sharedContent ? { ...initial, notes: withSource(initial.notes, sharedUrl) } : initial,
  );
  const [problems, setProblems] = useState<RecipeProblem[]>([]);
  const [entry, setEntry] = useState('');
  const [entryHint, setEntryHint] = useState<string | null>(null);
  // Gespeichert (Id des Rezepts) oder verworfen: dann darf der Screen ohne Rückfrage zu.
  const [savedId, setSavedId] = useState<string | null>(null);
  const [discarded, setDiscarded] = useState(false);
  const [pasting, setPasting] = useState(sharedContent !== null);
  const [importInfo, setImportInfo] = useState<string | null>(null);
  const canImport =
    !recipeId && draft.title === '' && draft.ingredients.length === 0 && draft.steps.length === 0;

  const dirty = savedId === null && !discarded && JSON.stringify(draft) !== JSON.stringify(initial);

  usePreventRemove(dirty, ({ repeat }) => {
    Alert.alert(de.recipeForm.discardTitle, de.recipeForm.discardText, [
      { text: de.recipeForm.keepEditing, style: 'cancel' },
      {
        text: de.recipeForm.discard,
        style: 'destructive',
        onPress: () => {
          setDiscarded(true);
          repeat();
        },
      },
    ]);
  });

  // Nach dem Speichern: neues Rezept → gleich anzeigen, bearbeitetes → zurück zur Ansicht.
  useEffect(() => {
    if (savedId === null) return;
    if (recipeId) router.back();
    else router.replace({ pathname: '/recipe/[id]', params: { id: savedId } });
  }, [savedId, recipeId]);

  const knownNames = useMemo(() => catalog.map((i) => i.nameNormalized), [catalog]);
  const parsed = useMemo(() => parseQuickInput(entry, knownNames), [entry, knownNames]);
  const suggestions = useMemo(() => searchItems(parsed.name, catalog, 5), [parsed.name, catalog]);
  const exactMatch = suggestions.find((s) => s.nameNormalized === normalizeItemName(parsed.name));

  function update(changes: Partial<RecipeDraft>) {
    setDraft((d) => ({ ...d, ...changes }));
    setProblems([]);
  }

  function updateIngredient(key: string, changes: Partial<DraftIngredient>) {
    setDraft((d) => ({
      ...d,
      ingredients: d.ingredients.map((i) => (i.key === key ? { ...i, ...changes } : i)),
    }));
  }

  /** Zutat aus der Eingabe übernehmen; die Menge kommt aus dem Rest der Eingabe. */
  function addIngredient(itemId: string | null, name: string, quantity: string | null) {
    if (hasIngredient(draft, itemId, name)) {
      setEntryHint(de.recipeForm.alreadyThere(name));
      return;
    }
    const ingredient: DraftIngredient = {
      key: newId(),
      id: null,
      itemId,
      name,
      quantity: quantity ?? '',
      optional: false,
    };
    setDraft((d) => ({ ...d, ingredients: [...d.ingredients, ingredient] }));
    setEntry('');
    setEntryHint(null);
  }

  /** Enter in der Zutaten-Eingabe: bekannter Artikel, sonst neuer (wird beim Speichern angelegt). */
  function onSubmitEntry(text: string) {
    const input = parseQuickInput(text, knownNames);
    if (!input.name) return;
    const match = catalog.find((c) => c.nameNormalized === normalizeItemName(input.name));
    addIngredient(match?.id ?? null, match?.name ?? displayItemName(input.name), input.note);
  }

  /**
   * Text erkennen und ins Formular übernehmen; false, wenn darin nichts Brauchbares steht.
   * Ein Link (auch mit Titel davor) → Seite abrufen. Sonst per KI (Edge Function); ohne Netz oder bei Fehlern mit dem einfachen Parser.
   */
  async function importText(text: string): Promise<boolean | string> {
    const link = pageLink(text);
    if (link) return importLink(link);
    let parsed: ParsedRecipe;
    let fallback = false;
    try {
      parsed = await importRecipeWithAi(
        { text },
        catalog.map((i) => i.name),
      );
    } catch (error) {
      console.warn('KI-Import fehlgeschlagen, einfache Erkennung', error);
      parsed = parseRecipeText(text);
      fallback = true;
    }
    return applyImported(parsed, fallback);
  }

  /**
   * Import aus Link (V3 Schritt 3): Seite vom Handy abrufen. Deutsche Seiten mit schema.org-Daten
   * werden ohne KI übernommen; fremdsprachige gehen zum Übersetzen an die KI, Seiten ohne Daten
   * mit ihrem Text. Ohne KI bleibt das erkannte Rezept bzw. eine Meldung zum Einfügen.
   */
  async function importLink(url: string): Promise<boolean | string> {
    let html: string;
    try {
      html = await fetchRecipePage(url);
    } catch (error) {
      console.warn('Seite nicht abrufbar', error);
      return de.recipeForm.linkFailed;
    }
    const structured = recipeFromHtml(html);
    if (structured && isGermanPage(html)) return applyImported(structured, false, url);
    try {
      const parsed = await importRecipeWithAi(
        { text: structured ? recipeAsText(structured) : pageText(html) },
        catalog.map((i) => i.name),
      );
      const categories = structured?.categories ?? [];
      if (applyImported({ ...parsed, categories }, false, url)) return true;
    } catch (error) {
      console.warn('KI-Import der Seite fehlgeschlagen', error);
      if (structured) return applyImported(structured, true, url);
    }
    return de.recipeForm.linkNoRecipe;
  }

  /** Geteiltes Bild per KI lesen; false, wenn das nicht geht (ohne KI gibt es keinen Rückfall). */
  async function importImage(): Promise<boolean> {
    if (!sharedImage) return false;
    try {
      const parsed = await importRecipeWithAi(
        { image: await readImage(sharedImage) },
        catalog.map((i) => i.name),
      );
      return applyImported(parsed, false);
    } catch (error) {
      console.warn('Bild-Import fehlgeschlagen', error);
      return false;
    }
  }

  /** Erkanntes Rezept ins Formular übernehmen; false, wenn nichts Brauchbares erkannt wurde. */
  function applyImported(
    parsed: ParsedRecipe,
    fallback: boolean,
    source: string | null = sharedUrl,
  ): boolean {
    if (isEmptyRecipe(parsed)) return false;
    const recognized = draftFromParsed(parsed, catalog);
    // Schon gewählte Kategorien bleiben erhalten; sonst die vorgeschlagenen (z. B. von der Seite).
    const imported = {
      ...recognized,
      notes: withSource(recognized.notes, source),
      categories: draft.categories.length > 0 ? draft.categories : (parsed.categories ?? []),
    };
    setDraft(imported);
    setProblems([]);
    setImportInfo(
      de.recipeForm.imported(
        imported.ingredients.length,
        imported.steps.length,
        imported.ingredients.filter((i) => i.itemId === null).map((i) => i.name),
        fallback,
      ),
    );
    setPasting(false);
    return true;
  }

  useEffect(() => {
    if (suggested && catalogLoaded) applyImported(suggested, false);
    // Nur einmal, sobald der Katalog da ist – applyImported setzt nur Zustand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggested, catalogLoaded]);

  function save() {
    const found = checkRecipe(draft);
    if (found.length > 0) {
      setProblems(found);
      return;
    }
    setSavedId(saveRecipe(householdId, recipeId, draft));
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.colors.background }]}
      behavior="padding"
    >
      <Stack.Screen
        options={{
          title: recipeId ? de.recipeForm.editTitle : de.recipeForm.newTitle,
          headerRight: () => (
            <Button mode="contained" onPress={save}>
              {de.recipeForm.save}
            </Button>
          ),
        }}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {problems.map((p) => (
          <HelperText key={p} type="error" style={styles.problem}>
            {de.recipeForm.problems[p]}
          </HelperText>
        ))}
        {canImport ? (
          <Button
            mode="outlined"
            icon="clipboard-text-outline"
            style={styles.fromText}
            onPress={() => setPasting(true)}
          >
            {de.recipeForm.fromText}
          </Button>
        ) : null}
        {importInfo ? (
          <HelperText type="info" style={styles.problem}>
            {importInfo}
          </HelperText>
        ) : null}

        <TextInput
          mode="outlined"
          label={de.recipeForm.titleLabel}
          value={draft.title}
          onChangeText={(title) => update({ title })}
          error={problems.includes('titleEmpty')}
          autoFocus={!recipeId}
        />
        <View style={styles.row}>
          <TextInput
            mode="outlined"
            style={styles.flex}
            label={de.recipeForm.servingsLabel}
            value={draft.servings}
            onChangeText={(servings) => update({ servings })}
            keyboardType="number-pad"
            error={problems.includes('servingsInvalid')}
          />
          <TextInput
            mode="outlined"
            style={styles.flex}
            label={de.recipeForm.durationLabel}
            value={draft.duration}
            onChangeText={(duration) => update({ duration })}
            keyboardType="number-pad"
            error={problems.includes('durationInvalid')}
          />
        </View>

        <Text variant="titleSmall" accessibilityRole="header" style={styles.subheader}>
          {de.recipeForm.categoriesTitle}
        </Text>
        <View style={styles.chips}>
          {RECIPE_CATEGORIES.map((c) => {
            const selected = draft.categories.includes(c);
            return (
              <Chip
                key={c}
                {...choiceChipProps(theme, selected)}
                onPress={() => update({ categories: toggleCategory(draft.categories, c) })}
              >
                {de.recipes.categories[c]}
              </Chip>
            );
          })}
        </View>

        <Text variant="titleSmall" accessibilityRole="header" style={styles.subheader}>
          {de.recipeForm.ingredientsTitle}
        </Text>
        {draft.ingredients.map((i) => (
          <View key={i.key} style={styles.ingredient}>
            <View style={styles.flex}>
              <Text variant="bodyLarge" numberOfLines={2}>
                {i.name}
              </Text>
              {i.itemId === null ? (
                <Text variant="labelSmall" style={{ color: theme.colors.primary }}>
                  {de.recipeForm.newIngredient}
                </Text>
              ) : null}
            </View>
            <TextInput
              mode="outlined"
              dense
              style={styles.quantity}
              placeholder={de.recipeForm.quantityLabel}
              value={i.quantity}
              onChangeText={(quantity) => updateIngredient(i.key, { quantity })}
            />
            <Chip
              compact
              // An: gefüllt mit Haken, aus: nur umrandet – sonst kaum zu unterscheiden.
              mode={i.optional ? 'flat' : 'outlined'}
              icon={i.optional ? 'check' : undefined}
              selected={i.optional}
              showSelectedCheck={false}
              style={styles.optional}
              accessibilityLabel={de.recipeForm.optionalHint(i.name)}
              onPress={() => updateIngredient(i.key, { optional: !i.optional })}
            >
              {de.recipeForm.optional}
            </Chip>
            <IconButton
              icon="close"
              size={20}
              accessibilityLabel={de.recipeForm.removeIngredient(i.name)}
              onPress={() =>
                setDraft((d) => ({
                  ...d,
                  ingredients: d.ingredients.filter((x) => x.key !== i.key),
                }))
              }
            />
          </View>
        ))}
        <TextInput
          mode="outlined"
          dense
          placeholder={de.recipeForm.ingredientPlaceholder}
          value={entry}
          onChangeText={(text) => {
            setEntry(text);
            setEntryHint(null);
          }}
          onSubmitEditing={(e) => onSubmitEntry(e.nativeEvent.text)}
          submitBehavior="submit"
          returnKeyType="done"
          autoCorrect={false}
          left={<TextInput.Icon icon="plus" />}
          right={entry ? <TextInput.Icon icon="close" onPress={() => setEntry('')} /> : undefined}
        />
        {entryHint ? <HelperText type="info">{entryHint}</HelperText> : null}
        {parsed.name ? (
          <Surface style={styles.suggestions} elevation={2}>
            {suggestions.map((s) => (
              <List.Item
                key={s.id}
                title={s.name}
                description={parsed.note ?? undefined}
                onPress={() => addIngredient(s.id, s.name, parsed.note)}
                left={(props) => <List.Icon {...props} icon="food-apple-outline" />}
              />
            ))}
            {!exactMatch ? (
              <List.Item
                title={de.recipeForm.addNewIngredient(displayItemName(parsed.name))}
                description={parsed.note ?? undefined}
                onPress={() => onSubmitEntry(entry)}
                left={(props) => <List.Icon {...props} icon="plus-circle-outline" />}
              />
            ) : null}
          </Surface>
        ) : null}

        <Text variant="titleSmall" accessibilityRole="header" style={styles.subheader}>
          {de.recipeForm.stepsTitle}
        </Text>
        {draft.steps.map((s, index) => (
          <View key={s.key} style={styles.step}>
            <TextInput
              mode="outlined"
              multiline
              style={styles.flex}
              // Neu angelegte Schritte gleich zum Tippen öffnen.
              autoFocus={s.id === null && s.text === ''}
              label={de.recipeForm.stepLabel(index + 1)}
              value={s.text}
              onChangeText={(text) =>
                setDraft((d) => ({
                  ...d,
                  steps: d.steps.map((x) => (x.key === s.key ? { ...x, text } : x)),
                }))
              }
            />
            <View>
              <IconButton
                icon="arrow-up"
                size={20}
                disabled={index === 0}
                accessibilityLabel={de.recipeForm.moveUp(index + 1)}
                onPress={() => update({ steps: moveInList(draft.steps, index, -1) })}
              />
              <IconButton
                icon="arrow-down"
                size={20}
                disabled={index === draft.steps.length - 1}
                accessibilityLabel={de.recipeForm.moveDown(index + 1)}
                onPress={() => update({ steps: moveInList(draft.steps, index, 1) })}
              />
              <IconButton
                icon="delete-outline"
                size={20}
                accessibilityLabel={de.recipeForm.removeStep(index + 1)}
                onPress={() => update({ steps: draft.steps.filter((x) => x.key !== s.key) })}
              />
            </View>
          </View>
        ))}
        <Button
          mode="contained-tonal"
          icon="plus"
          style={styles.addStep}
          onPress={() => update({ steps: [...draft.steps, { key: newId(), id: null, text: '' }] })}
        >
          {de.recipeForm.addStep}
        </Button>

        <TextInput
          mode="outlined"
          multiline
          label={de.recipeForm.notesLabel}
          value={draft.notes}
          onChangeText={(notes) => update({ notes })}
          style={styles.notes}
        />
      </ScrollView>
      {pasting ? (
        <TextImportDialog
          texts={{
            title: de.recipeForm.fromTextTitle,
            imageTitle: de.recipeForm.fromImageTitle,
            hint: de.recipeForm.fromTextHint,
            label: de.recipeForm.fromTextLabel,
            tip: de.recipeForm.fromTextTip,
            busy: de.recipeForm.fromTextBusy,
            imageBusy: de.recipeForm.fromImageBusy,
            imageFailed: de.recipeForm.fromImageFailed,
            nothing: de.recipeForm.fromTextNothing,
            apply: de.recipeForm.fromTextApply,
            cancel: de.recipeForm.cancel,
          }}
          onImport={importText}
          onDismiss={() => setPasting(false)}
          initialText={sharedText}
          image={sharedImage ?? undefined}
          onImportImage={importImage}
          ready={catalogLoaded}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 48, gap: 8 },
  problem: { paddingHorizontal: 0 },
  fromText: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  subheader: { fontWeight: '700', marginTop: 24, marginBottom: 8 },
  ingredient: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quantity: { width: 96 },
  // Feste Breite, damit der Haken beim Einschalten die Zeile nicht verschiebt.
  optional: { width: 104 },
  suggestions: { borderRadius: 12, overflow: 'hidden' },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  addStep: { alignSelf: 'flex-start' },
  notes: { marginTop: 16, minHeight: 96 },
});
