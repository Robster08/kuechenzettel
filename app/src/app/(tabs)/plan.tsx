import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import {
  Button,
  Dialog,
  IconButton,
  Portal,
  Snackbar,
  Text,
  TouchableRipple,
  useTheme,
} from 'react-native-paper';

import {
  addPlanEntry,
  movePlanEntry,
  removePlanEntry,
  restorePlanEntries,
  setPlanServings,
  usePlanEntries,
  type PlanEntry,
} from '@/db/mealPlan';
import { useRecipes } from '@/db/recipes';
import {
  groupPlan,
  isAfterSlot,
  leftoversDays,
  leftoversDefaultSlot,
  MEALS,
  planDays,
  recipesToShop,
  shortDate,
  weekday,
  type Meal,
  type RecipeToShop,
} from '@/domain/mealPlan';
import { toIsoDate } from '@/domain/pantry';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { usePlanView } from '@/lib/preferences';
import { pantryStatusColors } from '@/ui/PantryStatusChip';
import { PlanAddDialog } from '@/ui/PlanAddDialog';
import { PlanCalendar } from '@/ui/PlanCalendar';
import { PlanServingsDialog } from '@/ui/PlanServingsDialog';
import { PlanSlotDialog } from '@/ui/PlanSlotDialog';
import { WeekToListDialog } from '@/ui/WeekToListDialog';
import { dayLabel, planEntryTitle as entryTitle, shortDayLabel } from '@/ui/planFormat';

type Sheet =
  | { kind: 'add'; date: string; meal: Meal }
  | { kind: 'actions'; entry: PlanEntry }
  | { kind: 'move'; entry: PlanEntry }
  | { kind: 'leftovers'; entry: PlanEntry }
  | { kind: 'weekToList'; toShop: RecipeToShop[] }
  | { kind: 'servings'; entry: PlanEntry };

/**
 * Wochenplan (V2, P1): 7 Tage ab heute (wochenweise blättern), je Tag Mittag und Abend.
 * „+“ trägt ein Rezept oder Freitext ein; Antippen öffnet das Rezept, langes Drücken bietet
 * Portionen, Verschieben, Reste einplanen (P2) und Entfernen (mit Rückgängig). Oben „Fehlendes für die
 * Woche“: Zutaten der geplanten Rezepte ab heute auf die Einkaufsliste. Alternativ als Kalender (Wochenraster), umschaltbar
 * oben rechts, pro Gerät gemerkt. Liest nur lokal.
 */
export default function PlanScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { household } = useHousehold();
  const householdId = household?.id ?? '';
  const [weekOffset, setWeekOffset] = useState(0);
  const [view, setView] = usePlanView();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [notice, setNotice] = useState<{
    text: string;
    action?: { label: string; onPress: () => void };
  } | null>(null);

  const today = new Date();
  const todayIso = toIsoDate(today);
  // Tage hängen nur vom Kalendertag ab, nicht von der Uhrzeit.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const days = useMemo(() => planDays(new Date(), weekOffset), [todayIso, weekOffset]);
  const entries = usePlanEntries(householdId, days[0], days[days.length - 1]);
  const plan = useMemo(() => groupPlan(entries, days), [entries, days]);
  const recipes = useRecipes(householdId);
  const missingByRecipe = useMemo(
    () => new Map(recipes.map((r) => [r.id, r.ingredientCount === 0 ? null : r.missing])),
    [recipes],
  );

  const actor = household && session ? { householdId, userId: session.user.id } : null;

  function add(date: string, meal: Meal, content: { recipeId: string } | { freeText: string }) {
    setSheet(null);
    if (!actor) return;
    addPlanEntry(actor, date, meal, content);
  }

  function remove(entry: PlanEntry) {
    setSheet(null);
    const ids = removePlanEntry(entry.id);
    setNotice({
      text: (ids.length > 1 ? de.plan.removedWithLeftovers : de.plan.removed)(entryTitle(entry)),
      action: { label: de.plan.undo, onPress: () => restorePlanEntries(ids) },
    });
  }

  function openWeekToList() {
    // Nur Rezepte mit Zutaten – sonst gäbe es nichts auszuwählen.
    const withIngredients = new Set(recipes.filter((r) => r.ingredientCount > 0).map((r) => r.id));
    const toShop = recipesToShop(entries, todayIso).filter((r) => withIngredients.has(r.recipeId));
    if (toShop.length === 0) setNotice({ text: de.plan.weekToListNothing });
    else setSheet({ kind: 'weekToList', toShop });
  }

  function planLeftovers(cooked: PlanEntry, date: string, meal: Meal) {
    setSheet(null);
    if (!actor) return;
    const content = cooked.recipeId
      ? { recipeId: cooked.recipeId }
      : { freeText: cooked.freeText ?? '' };
    const id = addPlanEntry(actor, date, meal, content, cooked.id);
    setNotice({
      text: de.plan.leftoversScheduled(shortDayLabel(date, today, meal)),
      action: { label: de.plan.undo, onPress: () => removePlanEntry(id) },
    });
  }

  function move(entry: PlanEntry, date: string, meal: Meal) {
    setSheet(null);
    if (date === entry.date && meal === entry.meal) return;
    movePlanEntry(entry.id, date, meal);
    setNotice({ text: de.plan.moved(shortDayLabel(date, today, meal)) });
  }

  /** Rezept mit den geplanten Portionen öffnen (Mengen dort gleich umgerechnet). */
  function recipeParams(entry: PlanEntry) {
    return entry.servings === null
      ? { id: entry.recipeId! }
      : { id: entry.recipeId!, servings: String(entry.servings) };
  }

  function open(entry: PlanEntry) {
    if (entry.recipeId && !entry.recipeDeleted) {
      router.push({ pathname: '/recipe/[id]', params: recipeParams(entry) });
    } else {
      setSheet({ kind: 'actions', entry });
    }
  }

  // Verschieben: die nächsten zwei Wochen, dazu der bisherige Tag, falls er davor liegt.
  const moveDays = useMemo(() => {
    const upcoming = [...planDays(new Date(), 0), ...planDays(new Date(), 1)];
    if (sheet?.kind !== 'move' || upcoming.includes(sheet.entry.date)) return upcoming;
    return [sheet.entry.date, ...upcoming];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayIso, sheet]);

  // Wochenleiste: Antippen scrollt zum Tag (Lage der Tageskarten aus onLayout).
  const scrollRef = useRef<ScrollViewInstance>(null);
  const dayOffsets = useRef<Record<string, number>>({});
  function scrollToDay(date: string) {
    const y = dayOffsets.current[date];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
  }

  const muted = { color: theme.colors.onSurfaceVariant };

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <View style={styles.weekBar}>
        <IconButton
          icon="chevron-left"
          accessibilityLabel={de.plan.previousWeek}
          onPress={() => setWeekOffset((w) => w - 1)}
        />
        <View style={styles.weekCenter}>
          <Text variant="titleMedium" style={styles.bold}>
            {de.plan.range(shortDate(days[0]), shortDate(days[days.length - 1]))}
          </Text>
          {weekOffset !== 0 ? (
            <Button compact onPress={() => setWeekOffset(0)}>
              {de.plan.thisWeek}
            </Button>
          ) : null}
        </View>
        <IconButton
          icon="chevron-right"
          accessibilityLabel={de.plan.nextWeek}
          onPress={() => setWeekOffset((w) => w + 1)}
        />
        <IconButton
          icon={view === 'list' ? 'calendar-month-outline' : 'format-list-bulleted'}
          accessibilityLabel={view === 'list' ? de.plan.showCalendar : de.plan.showList}
          onPress={() => setView(view === 'list' ? 'calendar' : 'list')}
        />
      </View>

      {view === 'list' ? (
        <View style={styles.strip}>
          {plan.map((day) => {
            const isToday = day.date === todayIso;
            const planned = MEALS.some((meal) => day[meal].length > 0);
            const fg = isToday ? theme.colors.onPrimary : theme.colors.onSurface;
            return (
              <TouchableRipple
                key={day.date}
                borderless
                accessibilityRole="button"
                accessibilityLabel={dayLabel(day.date, today)}
                onPress={() => scrollToDay(day.date)}
                style={[
                  styles.stripDay,
                  {
                    backgroundColor: isToday ? theme.colors.primary : theme.colors.elevation.level1,
                    opacity: day.date < todayIso ? 0.6 : 1,
                  },
                ]}
              >
                <View style={styles.stripInner}>
                  <Text
                    variant="labelSmall"
                    style={{ color: isToday ? fg : theme.colors.onSurfaceVariant }}
                  >
                    {de.plan.weekdays[weekday(day.date)]}
                  </Text>
                  <Text variant="titleMedium" style={[styles.bold, { color: fg }]}>
                    {Number(day.date.slice(8))}
                  </Text>
                  <View
                    style={[
                      styles.dot,
                      {
                        backgroundColor: planned
                          ? isToday
                            ? theme.colors.onPrimary
                            : theme.colors.primary
                          : 'transparent',
                      },
                    ]}
                  />
                </View>
              </TouchableRipple>
            );
          })}
        </View>
      ) : null}

      <Button
        mode="contained"
        icon="cart-plus"
        buttonColor={theme.colors.primaryContainer}
        textColor={theme.colors.onPrimaryContainer}
        style={styles.weekToList}
        contentStyle={styles.weekToListContent}
        onPress={openWeekToList}
      >
        {de.plan.weekToList}
      </Button>

      {view === 'calendar' ? (
        <PlanCalendar
          plan={plan}
          today={today}
          todayIso={todayIso}
          missingByRecipe={missingByRecipe}
          onOpen={open}
          onActions={(entry) => setSheet({ kind: 'actions', entry })}
          onAdd={(date, meal) => setSheet({ kind: 'add', date, meal })}
        />
      ) : (
        <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
          {plan.map((day) => {
            const isToday = day.date === todayIso;
            const isPast = day.date < todayIso;
            return (
              <View
                key={day.date}
                onLayout={(e) => {
                  dayOffsets.current[day.date] = e.nativeEvent.layout.y;
                }}
                style={[
                  styles.day,
                  {
                    backgroundColor: theme.colors.elevation.level1,
                    borderColor: isToday ? theme.colors.primary : 'transparent',
                    opacity: isPast ? 0.6 : 1,
                  },
                ]}
              >
                <Text
                  variant="titleSmall"
                  style={[
                    styles.dayTitle,
                    styles.bold,
                    isToday ? { color: theme.colors.primary } : null,
                  ]}
                >
                  {dayLabel(day.date, today)}
                </Text>
                {MEALS.map((meal) => (
                  <View key={meal} style={styles.meal}>
                    <Text variant="labelLarge" style={[styles.mealLabel, muted]}>
                      {de.plan.meals[meal]}
                    </Text>
                    {/* Leerer Slot: kein Platzhalter, damit „Eintragen“ direkt neben der Mahlzeit steht. */}
                    <View style={day[meal].length > 0 ? styles.entries : null}>
                      {day[meal].map((entry) => {
                        // Reste brauchen keine Zutaten – kein Hinweis „fehlt“.
                        const missing =
                          entry.recipeId && !entry.leftoversOfId
                            ? missingByRecipe.get(entry.recipeId)
                            : undefined;
                        const colors = pantryStatusColors(
                          missing === 0 ? 'available' : 'low',
                          theme.dark,
                        );
                        return (
                          <TouchableRipple
                            key={entry.id}
                            style={styles.entry}
                            onPress={() => open(entry)}
                            onLongPress={() => setSheet({ kind: 'actions', entry })}
                          >
                            <View style={styles.entryRow}>
                              <Text
                                variant="bodyLarge"
                                style={[
                                  styles.entryText,
                                  entry.recipeDeleted ? styles.deleted : null,
                                  entry.recipeId ? null : muted,
                                ]}
                                numberOfLines={2}
                              >
                                {entryTitle(entry)}
                              </Text>
                              {missing !== undefined && missing !== null && !entry.recipeDeleted ? (
                                <Text
                                  variant="labelSmall"
                                  style={[
                                    styles.badge,
                                    { backgroundColor: colors.bg, color: colors.fg },
                                  ]}
                                >
                                  {missing === 0
                                    ? de.recipes.allThere
                                    : de.recipes.missingCount(missing)}
                                </Text>
                              ) : null}
                            </View>
                          </TouchableRipple>
                        );
                      })}
                    </View>
                    {day[meal].length === 0 ? (
                      <Button
                        compact
                        icon="plus"
                        style={styles.addEmpty}
                        accessibilityLabel={`${de.plan.add}: ${de.plan.meals[meal]}, ${dayLabel(day.date, today)}`}
                        onPress={() => setSheet({ kind: 'add', date: day.date, meal })}
                      >
                        {de.plan.add}
                      </Button>
                    ) : (
                      <IconButton
                        icon="plus"
                        size={20}
                        accessibilityLabel={`${de.plan.add}: ${de.plan.meals[meal]}, ${dayLabel(day.date, today)}`}
                        onPress={() => setSheet({ kind: 'add', date: day.date, meal })}
                      />
                    )}
                  </View>
                ))}
              </View>
            );
          })}
        </ScrollView>
      )}

      {sheet?.kind === 'add' ? (
        <PlanAddDialog
          title={shortDayLabel(sheet.date, today, sheet.meal)}
          recipes={recipes}
          onRecipe={(recipeId) => add(sheet.date, sheet.meal, { recipeId })}
          onFreeText={(freeText) => add(sheet.date, sheet.meal, { freeText })}
          onDismiss={() => setSheet(null)}
        />
      ) : null}

      {sheet?.kind === 'actions' ? (
        <Portal>
          <Dialog visible onDismiss={() => setSheet(null)}>
            <Dialog.Title numberOfLines={2}>{entryTitle(sheet.entry)}</Dialog.Title>
            <Dialog.Content>
              <Text style={muted}>
                {sheet.entry.recipeDeleted
                  ? de.plan.deletedRecipe
                  : shortDayLabel(sheet.entry.date, today, sheet.entry.meal)}
              </Text>
            </Dialog.Content>
            <Dialog.Actions style={styles.actions}>
              {sheet.entry.recipeId && !sheet.entry.recipeDeleted ? (
                <Button
                  icon="book-open-variant"
                  contentStyle={styles.actionContent}
                  onPress={() => {
                    const params = recipeParams(sheet.entry);
                    setSheet(null);
                    router.push({ pathname: '/recipe/[id]', params });
                  }}
                >
                  {de.plan.openRecipe}
                </Button>
              ) : null}
              {sheet.entry.recipeId &&
              sheet.entry.recipeServings &&
              !sheet.entry.leftoversOfId &&
              !sheet.entry.recipeDeleted ? (
                <Button
                  icon="account-multiple-outline"
                  contentStyle={styles.actionContent}
                  onPress={() => setSheet({ kind: 'servings', entry: sheet.entry })}
                >
                  {de.plan.servings}
                </Button>
              ) : null}
              {sheet.entry.leftoversOfId ? null : (
                <Button
                  icon="food-takeout-box-outline"
                  contentStyle={styles.actionContent}
                  onPress={() => setSheet({ kind: 'leftovers', entry: sheet.entry })}
                >
                  {de.plan.leftovers}
                </Button>
              )}
              <Button
                icon="calendar-arrow-right"
                contentStyle={styles.actionContent}
                onPress={() => setSheet({ kind: 'move', entry: sheet.entry })}
              >
                {de.plan.move}
              </Button>
              <Button
                icon="delete-outline"
                contentStyle={styles.actionContent}
                textColor={theme.colors.error}
                onPress={() => remove(sheet.entry)}
              >
                {de.plan.remove}
              </Button>
            </Dialog.Actions>
          </Dialog>
        </Portal>
      ) : null}

      {sheet?.kind === 'move' ? (
        <PlanSlotDialog
          title={de.plan.moveTitle(entryTitle(sheet.entry))}
          confirmLabel={de.plan.moveConfirm}
          days={moveDays}
          today={today}
          initialDate={sheet.entry.date}
          initialMeal={sheet.entry.meal}
          onConfirm={(date, meal) => move(sheet.entry, date, meal)}
          onDismiss={() => setSheet(null)}
        />
      ) : null}

      {sheet?.kind === 'leftovers' ? (
        <PlanSlotDialog
          title={de.plan.leftoversTitle(entryTitle(sheet.entry))}
          confirmLabel={de.plan.leftoversConfirm}
          days={leftoversDays(sheet.entry.date)}
          today={today}
          initialDate={leftoversDefaultSlot(sheet.entry).date}
          initialMeal={leftoversDefaultSlot(sheet.entry).meal}
          problem={(date, meal) =>
            isAfterSlot({ date, meal }, sheet.entry) ? null : de.plan.leftoversTooEarly
          }
          onConfirm={(date, meal) => planLeftovers(sheet.entry, date, meal)}
          onDismiss={() => setSheet(null)}
        />
      ) : null}

      {sheet?.kind === 'servings' && sheet.entry.recipeServings ? (
        <PlanServingsDialog
          title={sheet.entry.recipeTitle ?? ''}
          recipeServings={sheet.entry.recipeServings}
          servings={sheet.entry.servings}
          onConfirm={(servings) => {
            setPlanServings(sheet.entry.id, servings);
            setSheet(null);
          }}
          onDismiss={() => setSheet(null)}
        />
      ) : null}

      {sheet?.kind === 'weekToList' && actor ? (
        <WeekToListDialog
          actor={actor}
          toShop={sheet.toShop}
          onDone={(count) => {
            setSheet(null);
            setNotice({
              text: de.recipes.addedToList(count),
              action: { label: de.recipes.showList, onPress: () => router.navigate('/') },
            });
          }}
          onDismiss={() => setSheet(null)}
        />
      ) : null}

      <Snackbar
        visible={notice !== null}
        onDismiss={() => setNotice(null)}
        duration={5000}
        action={notice?.action}
      >
        {notice?.text ?? ''}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  weekBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekCenter: { flex: 1, alignItems: 'center' },
  bold: { fontWeight: '700' },
  strip: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingBottom: 8 },
  stripDay: { flex: 1, borderRadius: 12 },
  stripInner: { alignItems: 'center', paddingVertical: 6, gap: 2 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  weekToList: { marginHorizontal: 16, marginBottom: 12, borderRadius: 12 },
  weekToListContent: { height: 48 },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  day: { borderRadius: 16, borderWidth: 2, paddingTop: 10, paddingBottom: 4 },
  dayTitle: { paddingHorizontal: 16, paddingBottom: 2 },
  meal: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16 },
  mealLabel: { width: 56 },
  entries: { flex: 1, gap: 2 },
  addEmpty: { alignSelf: 'flex-start' },
  entry: { borderRadius: 8, paddingVertical: 6, paddingHorizontal: 4 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  entryText: { flex: 1 },
  deleted: { textDecorationLine: 'line-through' },
  badge: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  // Auswahlliste statt Knopfreihe: linksbündig über die ganze Breite.
  actions: { flexDirection: 'column', alignItems: 'stretch' },
  actionContent: { justifyContent: 'flex-start' },
});
