import { ScrollView, StyleSheet } from 'react-native';
import { Button, Dialog, List, Portal, useTheme } from 'react-native-paper';

import type { CookWithMatch } from '@/domain/recipes';
import { de } from '@/lib/de';

type Recipe = CookWithMatch<{ id: string; title: string; missing: number }>;

type Props = {
  recipes: Recipe[];
  onOpen: (recipeId: string) => void;
  onDismiss: () => void;
};

/**
 * „Damit kochen“: Rezepte, die bald ablaufende Vorratsartikel verbrauchen – die mit den meisten
 * zuerst (domain `recipesForExpiring`). Antippen öffnet das Rezept.
 */
export function CookWithDialog({ recipes, onOpen, onDismiss }: Props) {
  const theme = useTheme();
  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss} style={styles.dialog}>
        <Dialog.Title>{de.pantry.cookWith.title}</Dialog.Title>
        <Dialog.ScrollArea>
          <ScrollView contentContainerStyle={styles.content}>
            {recipes.map((r) => (
              <List.Item
                key={r.id}
                title={r.title}
                description={de.pantry.cookWith.description(r.uses, r.missing)}
                descriptionNumberOfLines={2}
                onPress={() => onOpen(r.id)}
                left={(props) => (
                  <List.Icon {...props} icon="silverware-fork-knife" color={theme.colors.primary} />
                )}
                right={(props) => <List.Icon {...props} icon="chevron-right" />}
              />
            ))}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{de.pantry.cookWith.close}</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  dialog: { maxHeight: '80%' },
  content: { paddingVertical: 8 },
});
