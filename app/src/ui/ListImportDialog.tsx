import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, Checkbox, Dialog, HelperText, List, Portal } from 'react-native-paper';

import type { ListImportEntry } from '@/domain/listImport';
import { de } from '@/lib/de';

type Props = {
  entries: ListImportEntry[];
  /** Artikel-IDs, die gerade offen auf der Liste stehen (Hinweis „steht schon drauf“). */
  openItemIds: Set<string>;
  /** true = ohne KI erkannt (Hinweis, genauer zu prüfen). */
  fallback: boolean;
  onConfirm: (entries: ListImportEntry[]) => void;
  onDismiss: () => void;
};

/**
 * Vorschau „Einkaufsliste aus Text“: alle erkannten Artikel mit Menge, alle vorausgewählt.
 * Hinweise „neuer Artikel“ (wird im Katalog angelegt) und „steht schon drauf“ (Menge wird nur
 * ergänzt). Erst „N Artikel hinzufügen“ schreibt in die Liste.
 */
export function ListImportDialog({ entries, openItemIds, fallback, onConfirm, onDismiss }: Props) {
  const [selected, setSelected] = useState(() => new Set(entries.map((e) => e.key)));

  function toggle(key: string) {
    setSelected((before) => {
      const next = new Set(before);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const chosen = entries.filter((e) => selected.has(e.key));

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>{de.shopping.previewTitle}</Dialog.Title>
        {fallback ? (
          <Dialog.Content>
            <HelperText type="info">{de.shopping.previewFallback}</HelperText>
          </Dialog.Content>
        ) : null}
        <Dialog.ScrollArea style={styles.area}>
          <ScrollView>
            {entries.map((e) => {
              const description = [
                e.quantity || null,
                e.itemId === null ? de.shopping.previewNew : null,
                e.itemId !== null && openItemIds.has(e.itemId) ? de.shopping.previewOnList : null,
              ]
                .filter(Boolean)
                .join(' · ');
              const checked = selected.has(e.key);
              return (
                <List.Item
                  key={e.key}
                  title={e.name}
                  description={description || undefined}
                  onPress={() => toggle(e.key)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  left={() => (
                    <Checkbox.Android
                      status={checked ? 'checked' : 'unchecked'}
                      onPress={() => toggle(e.key)}
                    />
                  )}
                />
              );
            })}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{de.shopping.cancel}</Button>
          <Button mode="contained" disabled={chosen.length === 0} onPress={() => onConfirm(chosen)}>
            {de.shopping.previewConfirm(chosen.length)}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  area: { paddingHorizontal: 8, maxHeight: 420 },
});
