import { ScrollView, StyleSheet, View } from 'react-native';
import { IconButton, List, Text, useTheme } from 'react-native-paper';

import { saveCategoryOrder, useCategories } from '@/db/shopping';
import { moveCategory } from '@/domain/shopping';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';

/**
 * Kategorie-Reihenfolge (B2): Pfeile hoch/runter statt Drag & Drop – das bräuchte zwei
 * native Bibliotheken und einen neuen Development-Build, für eine Liste, die man selten ändert.
 */
export default function CategoriesScreen() {
  const theme = useTheme();
  const { household } = useHousehold();
  const categories = useCategories(household?.id ?? '');

  function move(id: string, direction: -1 | 1) {
    saveCategoryOrder(moveCategory(categories, id, direction));
  }

  return (
    <ScrollView style={{ backgroundColor: theme.colors.background }}>
      <Text variant="bodyMedium" style={[styles.intro, { color: theme.colors.onSurfaceVariant }]}>
        {categories.length > 0 ? de.categories.intro : de.categories.empty}
      </Text>
      {categories.map((c, index) => (
        <List.Item
          key={c.id}
          title={c.name}
          right={() => (
            <View style={styles.buttons}>
              <IconButton
                icon="arrow-up"
                disabled={index === 0}
                accessibilityLabel={de.categories.moveUp(c.name)}
                onPress={() => move(c.id, -1)}
              />
              <IconButton
                icon="arrow-down"
                disabled={index === categories.length - 1}
                accessibilityLabel={de.categories.moveDown(c.name)}
                onPress={() => move(c.id, 1)}
              />
            </View>
          )}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  intro: { padding: 16 },
  buttons: { flexDirection: 'row' },
});
