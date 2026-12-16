import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Dialog, Portal, Text, useTheme } from 'react-native-paper';

import { de } from '@/lib/de';

type Props = { onDismiss: () => void };

/** Fenster „Neuigkeiten“ (Einstellungen → Info): die letzten Änderungen, neueste zuerst. */
export function ReleaseNotesDialog({ onDismiss }: Props) {
  const theme = useTheme();
  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss} style={styles.dialog}>
        <Dialog.Title>{de.releaseNotes.title}</Dialog.Title>
        <Dialog.ScrollArea>
          <ScrollView contentContainerStyle={styles.content}>
            {de.releaseNotes.entries.map((entry) => (
              <View key={entry.date} style={styles.entry}>
                <Text variant="titleSmall" style={{ color: theme.colors.primary }}>
                  {entry.date}
                </Text>
                {entry.items.map((item) => (
                  <View key={item} style={styles.item}>
                    <Text variant="bodyMedium">•</Text>
                    <Text variant="bodyMedium" style={styles.itemText}>
                      {item}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{de.releaseNotes.close}</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  dialog: { maxHeight: '80%' },
  content: { paddingVertical: 16, gap: 20 },
  entry: { gap: 6 },
  item: { flexDirection: 'row', gap: 8 },
  itemText: { flex: 1 },
});
