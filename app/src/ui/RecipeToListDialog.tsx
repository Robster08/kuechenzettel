import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, Checkbox, Dialog, List, Portal } from 'react-native-paper';

import { preselectForList, type IngredientAvailability } from '@/domain/recipes';
import { de } from '@/lib/de';

export type ToListIngredient = {
  id: string;
  name: string;
  quantity: string | null;
  optional: boolean;
  availability: IngredientAvailability;
  onList: boolean;
};

type Props = {
  /** Standard: „Auf die Einkaufsliste“. */
  title?: string;
  ingredients: ToListIngredient[];
  onConfirm: (ingredientIds: string[]) => void;
  onDismiss: () => void;
};

/**
 * Auswahlblatt „Auf die Einkaufsliste“ (D3): alle Zutaten mit Vorratsstatus, vorausgewählt sind
 * fehlende Pflicht-Zutaten (leer, knapp, nicht im Vorrat). Die Auswahl lässt sich ändern;
 * bestätigt wird mit „N Artikel hinzufügen“.
 */
export function RecipeToListDialog({ title, ingredients, onConfirm, onDismiss }: Props) {
  // Nur beim Öffnen vorauswählen – spätere Vorratsänderungen überschreiben die Auswahl nicht.
  const [selected, setSelected] = useState(
    () =>
      new Set(
        ingredients.filter((i) => preselectForList(i.availability, i.optional)).map((i) => i.id),
      ),
  );

  function toggle(id: string) {
    setSelected((before) => {
      const next = new Set(before);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Die Auswahl in der Reihenfolge des Rezepts, nur noch vorhandene Zutaten.
  const chosen = ingredients.filter((i) => selected.has(i.id)).map((i) => i.id);

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>{title ?? de.recipes.toListTitle}</Dialog.Title>
        <Dialog.ScrollArea style={styles.area}>
          <ScrollView>
            {ingredients.map((i) => {
              // „500 g · leer · steht auf der Liste“ – was bei der Entscheidung hilft.
              const description = [
                i.quantity,
                i.optional ? de.recipes.optional : null,
                de.recipes.ingredientStatus[i.availability],
                i.onList ? de.recipes.onList : null,
              ]
                .filter(Boolean)
                .join(' · ');
              const checked = selected.has(i.id);
              return (
                <List.Item
                  key={i.id}
                  title={i.name}
                  description={description}
                  onPress={() => toggle(i.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  left={() => (
                    <Checkbox.Android
                      status={checked ? 'checked' : 'unchecked'}
                      onPress={() => toggle(i.id)}
                    />
                  )}
                />
              );
            })}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{de.recipes.cancel}</Button>
          <Button mode="contained" disabled={chosen.length === 0} onPress={() => onConfirm(chosen)}>
            {de.recipes.toListConfirm(chosen.length)}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  area: { paddingHorizontal: 8, maxHeight: 420 },
});
