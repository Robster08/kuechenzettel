import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
  Chip,
  FAB,
  Icon,
  Searchbar,
  Text,
  TouchableRipple,
  useTheme,
} from 'react-native-paper';

import { useRecipes } from '@/db/recipes';
import {
  availableFilter,
  filterOptions,
  matchesFilter,
  type RecipeFilter,
} from '@/domain/recipeCategories';
import { filterRecipes } from '@/domain/recipes';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { choiceChipProps } from '@/ui/choiceChip';
import { pantryStatusColors } from '@/ui/PantryStatusChip';

/**
 * Rezepte-Übersicht (D2): alle Rezepte alphabetisch, je Rezept „Alles da“ bzw. „3 fehlen“ laut
 * Vorrat, Suche nach Titel oder Zutat und Filter nach Kategorie oder „Schnell“. Antippen öffnet das Rezept, „Neues Rezept“ das Formular.
 * Liest nur lokal.
 */
export default function RecipesScreen() {
  const theme = useTheme();
  const { household } = useHousehold();
  const recipes = useRecipes(household?.id ?? '');
  const [search, setSearch] = useState('');
  const [chosenFilter, setFilter] = useState<RecipeFilter>('all');
  const options = useMemo(() => filterOptions(recipes), [recipes]);
  // Passt kein Rezept mehr zum gewählten Filter (z. B. Kategorie entfernt), gilt „Alle“.
  const filter = availableFilter(chosenFilter, options);
  const filtered = useMemo(
    () => filterRecipes(recipes, search).filter((r) => matchesFilter(r, filter)),
    [recipes, search, filter],
  );

  function filterName(f: RecipeFilter): string {
    if (f === 'all') return de.recipes.filterAll;
    if (f === 'quick') return de.recipes.filterQuick;
    return de.recipes.categories[f];
  }

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      {recipes.length > 0 ? (
        <Searchbar
          style={[styles.search, { backgroundColor: theme.colors.surfaceVariant }]}
          mode="bar"
          placeholder={de.recipes.searchPlaceholder}
          value={search}
          onChangeText={setSearch}
        />
      ) : null}
      <Button
        mode="contained-tonal"
        icon="creation"
        style={styles.suggest}
        onPress={() => router.push('/suggest')}
      >
        {de.suggest.open}
      </Button>
      {options.length > 1 ? (
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
          >
            {options.map((o) => (
              <Chip
                key={o.filter}
                {...choiceChipProps(theme, o.filter === filter)}
                onPress={() => setFilter(o.filter)}
              >
                {o.filter === 'all'
                  ? de.recipes.filterAll
                  : de.recipes.filterLabel(filterName(o.filter), o.count)}
              </Chip>
            ))}
          </ScrollView>
        </View>
      ) : null}
      <FlatList
        data={filtered}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={filtered.length === 0 ? styles.emptyContainer : styles.list}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        ListHeaderComponent={
          filtered.length > 0 ? (
            <Text
              variant="bodyMedium"
              style={[styles.count, { color: theme.colors.onSurfaceVariant }]}
            >
              {de.recipes.count(filtered.length)}
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          <Text
            variant="bodyLarge"
            style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}
          >
            {search.trim()
              ? de.recipes.noMatches(search.trim())
              : filter !== 'all'
                ? de.recipes.noMatchesFilter(filterName(filter))
                : de.recipes.empty}
          </Text>
        }
        renderItem={({ item: r }) => {
          // Ohne Zutaten kein Kennzeichen; sonst „Alles da“ (grün) bzw. „2 fehlen“ (gelb).
          const label =
            r.ingredientCount === 0
              ? null
              : r.missing === 0
                ? de.recipes.allThere
                : de.recipes.missingCount(r.missing);
          const colors = pantryStatusColors(r.missing === 0 ? 'available' : 'low', theme.dark);
          const meta = de.recipes.meta(r.servings, r.durationMinutes, r.ingredientCount);
          return (
            <TouchableRipple
              borderless
              accessibilityRole="button"
              accessibilityLabel={[r.title, meta, label].filter(Boolean).join(', ')}
              onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: r.id } })}
              style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]}
            >
              <View style={styles.cardContent}>
                <View style={[styles.icon, { backgroundColor: theme.colors.primaryContainer }]}>
                  <Icon
                    source="silverware-fork-knife"
                    size={24}
                    color={theme.colors.onPrimaryContainer}
                  />
                </View>
                <View style={styles.flex}>
                  <Text variant="titleMedium" style={styles.title}>
                    {r.title}
                  </Text>
                  {meta ? (
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {meta}
                    </Text>
                  ) : null}
                  {label ? (
                    <View style={[styles.badge, { backgroundColor: colors.bg }]}>
                      <Icon
                        source={r.missing === 0 ? 'check-circle-outline' : 'alert-circle-outline'}
                        size={14}
                        color={colors.fg}
                      />
                      <Text variant="labelMedium" style={[styles.badgeText, { color: colors.fg }]}>
                        {label}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Icon source="chevron-right" size={24} color={theme.colors.onSurfaceVariant} />
              </View>
            </TouchableRipple>
          );
        }}
      />
      <FAB
        icon="plus"
        label={de.recipes.add}
        color={theme.colors.onPrimary}
        style={[styles.fab, { backgroundColor: theme.colors.primary }]}
        onPress={() => router.push('/recipe-form')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: { margin: 16, marginBottom: 4, borderRadius: 12 },
  suggest: { marginHorizontal: 16, marginTop: 8, marginBottom: 4 },
  filters: { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  // Platz unter dem letzten Rezept, damit der Knopf es nicht verdeckt.
  list: { paddingHorizontal: 16, paddingBottom: 96 },
  count: { paddingVertical: 8 },
  gap: { height: 8 },
  card: { borderRadius: 16 },
  cardContent: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  icon: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '700' },
  emptyContainer: { flexGrow: 1, justifyContent: 'center' },
  empty: { textAlign: 'center', padding: 24 },
  fab: { position: 'absolute', right: 16, bottom: 16 },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { fontWeight: '600' },
});
