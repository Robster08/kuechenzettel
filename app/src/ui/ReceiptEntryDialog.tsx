import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, Dialog, Portal, Text, TextInput, useTheme } from 'react-native-paper';

import { normalizeItemName } from '@/domain/names';
import type { ReceiptEntry } from '@/domain/receiptMatch';
import { searchItems, type SearchableItem } from '@/domain/shopping';
import { de } from '@/lib/de';

type Props = {
  entry: ReceiptEntry;
  catalog: SearchableItem[];
  onSave: (change: { itemId: string | null; name: string; quantity: string }) => void;
  onDismiss: () => void;
};

/** Bon-Zeile zuordnen: Artikel suchen oder neuen Namen eintippen, Menge korrigieren. */
export function ReceiptEntryDialog({ entry, catalog, onSave, onDismiss }: Props) {
  const theme = useTheme();
  const [name, setName] = useState(entry.name);
  const [quantity, setQuantity] = useState(entry.quantity);
  const suggestions = useMemo(() => searchItems(name, catalog, 5), [name, catalog]);
  const exact = catalog.find((i) => i.nameNormalized === normalizeItemName(name));

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>{de.receipt.editTitle}</Dialog.Title>
        <Dialog.Content style={styles.content}>
          <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {de.receipt.onReceiptAs(entry.receiptName)}
          </Text>
          <TextInput
            mode="outlined"
            dense
            autoFocus={!entry.name}
            label={de.receipt.itemLabel}
            value={name}
            onChangeText={setName}
            maxLength={80}
          />
          <View style={styles.wrap}>
            {suggestions
              .filter((s) => s.id !== exact?.id)
              .map((s) => (
                <Chip key={s.id} mode="outlined" onPress={() => setName(s.name)}>
                  {s.name}
                </Chip>
              ))}
          </View>
          <TextInput
            mode="outlined"
            dense
            label={de.receipt.quantityLabel}
            value={quantity}
            onChangeText={setQuantity}
            maxLength={120}
          />
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{de.receipt.cancel}</Button>
          <Button
            mode="contained"
            disabled={!name.trim()}
            onPress={() =>
              onSave({
                itemId: exact?.id ?? null,
                name: exact?.name ?? name.trim(),
                quantity: quantity.trim(),
              })
            }
          >
            {de.receipt.apply}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
