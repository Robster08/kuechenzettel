import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Divider, FAB, List, Searchbar, Text, useTheme } from 'react-native-paper';

import { useRecipes } from '@/db/recipes';
import { filterRecipes } from '@/domain/recipes';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { pantryStatusColors } from '@/ui/PantryStatusChip';

/**
 * Rezepte-Übersicht (D2): alle Rezepte alphabetisch, je Rezept „Alles da“ bzw. „3 fehlen“ laut
 * Vorrat, Suche nach Titel oder Zutat. Antippen öffnet das Rezept, „Neues Rezept“ das Formular.
 * Liest nur lokal.
 */
export default function RecipesScreen() {
  const theme = useTheme();
  const { household } = useHousehold();
  const recipes = useRecipes(household?.id ?? '');
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => filterRecipes(recipes, search), [recipes, search]);

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      {recipes.length > 0 ? (
        <Searchbar
          style={styles.search}
          mode="bar"
          placeholder={de.recipes.searchPlaceholder}
          value={search}
          onChangeText={setSearch}
        />
      ) : null}
      <FlatList
        data={filtered}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={filtered.length === 0 ? styles.emptyContainer : styles.list}
        ItemSeparatorComponent={Divider}
        ListEmptyComponent={
          <Text
            variant="bodyLarge"
            style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}
          >
            {search.trim() ? de.recipes.noMatches(search.trim()) : de.recipes.empty}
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
          return (
            <List.Item
              title={r.title}
              description={de.recipes.meta(r.servings, r.durationMinutes, r.ingredientCount)}
              onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: r.id } })}
              left={(props) => <List.Icon {...props} icon="silverware-fork-knife" />}
              right={() =>
                label ? (
                  <Text
                    variant="labelMedium"
                    style={[styles.badge, { backgroundColor: colors.bg, color: colors.fg }]}
                  >
                    {label}
                  </Text>
                ) : null
              }
            />
          );
        }}
      />
      <FAB
        icon="plus"
        label={de.recipes.add}
        style={styles.fab}
        onPress={() => router.push('/recipe-form')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: { margin: 12, marginBottom: 4 },
  // Platz unter dem letzten Rezept, damit der Knopf es nicht verdeckt.
  list: { paddingBottom: 96 },
  emptyContainer: { flexGrow: 1, justifyContent: 'center' },
  empty: { textAlign: 'center', padding: 24 },
  fab: { position: 'absolute', right: 16, bottom: 16 },
  // Wie das „da“ in der Einkaufsliste.
  badge: {
    alignSelf: 'center',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
});
