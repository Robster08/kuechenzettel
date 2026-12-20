import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Icon, Text, TouchableRipple, useTheme } from 'react-native-paper';

import type { PlanEntry } from '@/db/mealPlan';
import { MEALS, weekday, type DayPlan, type Meal } from '@/domain/mealPlan';
import { de } from '@/lib/de';

import { pantryStatusColors } from './PantryStatusChip';
import { dayLabel, planEntryTitle } from './planFormat';

type Props = {
  plan: DayPlan<PlanEntry>[];
  today: Date;
  todayIso: string;
  /** Fehlende Zutaten je Rezept (null = Rezept ohne Zutaten). */
  missingByRecipe: Map<string, number | null>;
  onOpen: (entry: PlanEntry) => void;
  onActions: (entry: PlanEntry) => void;
  onAdd: (date: string, meal: Meal) => void;
};

/**
 * Kalenderansicht des Wochenplans: je Tag eine Zeile, Mittag und Abend als zwei breite Spalten –
 * die ganze Woche auf einen Bildschirm, Namen meist ohne Trennung. Leere Fläche einer Zelle
 * antippen trägt ein, Einträge verhalten sich wie in der Liste (antippen öffnet, lange drücken
 * bietet Aktionen). Bei vielen Einträgen wird gescrollt.
 */
export function PlanCalendar({
  plan,
  today,
  todayIso,
  missingByRecipe,
  onOpen,
  onActions,
  onAdd,
}: Props) {
  const theme = useTheme();
  const muted = { color: theme.colors.onSurfaceVariant };

  return (
    <View style={styles.screen}>
      <View style={styles.row}>
        <View style={styles.dayCol} />
        {MEALS.map((meal) => (
          <Text key={meal} variant="labelMedium" style={[styles.mealHead, muted]}>
            {de.plan.meals[meal]}
          </Text>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.grid}>
        {plan.map((day) => {
          const isToday = day.date === todayIso;
          const color = isToday ? theme.colors.tertiary : theme.colors.onSurface;
          return (
            <View
              key={day.date}
              style={[styles.row, styles.dayRow, day.date < todayIso ? styles.past : null]}
            >
              <View style={styles.dayCol} accessible accessibilityLabel={dayLabel(day.date, today)}>
                <Text variant="labelMedium" style={{ color }}>
                  {de.plan.weekdays[weekday(day.date)]}
                </Text>
                <Text variant="titleMedium" style={{ color }}>
                  {Number(day.date.slice(8, 10))}
                </Text>
              </View>
              {MEALS.map((meal) => (
                <Pressable
                  key={meal}
                  style={[
                    styles.cell,
                    { backgroundColor: theme.colors.elevation.level2 },
                    isToday ? { borderColor: theme.colors.tertiary } : null,
                  ]}
                  android_ripple={{ color: theme.colors.outlineVariant }}
                  accessibilityRole="button"
                  accessibilityLabel={`${de.plan.add}: ${de.plan.meals[meal]}, ${dayLabel(day.date, today)}`}
                  onPress={() => onAdd(day.date, meal)}
                >
                  {day[meal].map((entry) => (
                    <CalendarEntry
                      key={entry.id}
                      entry={entry}
                      missing={
                        // Reste brauchen keine Zutaten – kein Hinweis „fehlt“.
                        entry.recipeId && !entry.leftoversOfId
                          ? missingByRecipe.get(entry.recipeId)
                          : undefined
                      }
                      onPress={() => onOpen(entry)}
                      onLongPress={() => onActions(entry)}
                    />
                  ))}
                  {day[meal].length === 0 ? (
                    <View style={styles.empty}>
                      <Icon source="plus" size={18} color={theme.colors.outlineVariant} />
                    </View>
                  ) : null}
                </Pressable>
              ))}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

function CalendarEntry({
  entry,
  missing,
  onPress,
  onLongPress,
}: {
  entry: PlanEntry;
  missing: number | null | undefined;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  const isRecipe = entry.recipeId !== null && !entry.recipeDeleted;
  // Rezepte farbig nach Vorrat (alles da / etwas fehlt), Freitext neutral.
  const colors =
    isRecipe && missing !== null && missing !== undefined
      ? pantryStatusColors(missing === 0 ? 'available' : 'low', theme.dark)
      : {
          bg: theme.colors.surface,
          fg: isRecipe ? theme.colors.onSurface : theme.colors.onSurfaceVariant,
        };
  const title = planEntryTitle(entry);

  return (
    <TouchableRipple
      style={[styles.entry, { backgroundColor: colors.bg }]}
      borderless
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityLabel={title}
    >
      <Text
        variant="bodyMedium"
        style={[
          styles.entryText,
          { color: colors.fg },
          entry.recipeDeleted ? styles.deleted : null,
        ]}
        numberOfLines={2}
        android_hyphenationFrequency="full"
      >
        {title}
      </Text>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 8 },
  // Zeilen teilen sich die Höhe des Bildschirms, wachsen aber bei vielen Einträgen (dann Scrollen).
  grid: { flexGrow: 1, gap: 4, paddingBottom: 8 },
  row: { flexDirection: 'row', gap: 4 },
  dayRow: { flexGrow: 1, minHeight: 56 },
  dayCol: { width: 36, alignItems: 'center', justifyContent: 'center' },
  mealHead: { flex: 1, paddingHorizontal: 4, paddingBottom: 4 },
  past: { opacity: 0.6 },
  cell: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'transparent',
    padding: 4,
    gap: 4,
    overflow: 'hidden',
  },
  entry: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 4 },
  entryText: { lineHeight: 18 },
  deleted: { textDecorationLine: 'line-through' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
