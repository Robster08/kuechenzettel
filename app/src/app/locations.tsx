import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
  Dialog,
  HelperText,
  IconButton,
  List,
  Portal,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';

import {
  addStorageLocation,
  countPantryAtLocation,
  deleteStorageLocation,
  renameStorageLocation,
  saveLocationOrder,
  useStorageLocations,
} from '@/db/pantry';
import type { LocationNameProblem } from '@/domain/pantry';
import { moveCategory } from '@/domain/shopping';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';

/** Offener Namens-Dialog: neuer Lagerort (id null) oder Umbenennen. */
type Editing = { id: string | null; name: string; problem: LocationNameProblem | null };

/**
 * Lagerorte verwalten (C5): anlegen, umbenennen (Antippen), sortieren (Pfeile wie bei den
 * Kategorien), löschen. Gelöschte Lagerorte machen ihre Einträge zu „Ohne Lagerort“.
 */
export default function LocationsScreen() {
  const theme = useTheme();
  const { household } = useHousehold();
  const householdId = household?.id ?? '';
  const locations = useStorageLocations(householdId);
  const [editing, setEditing] = useState<Editing | null>(null);

  /** `typed`: Text aus dem Enter-Ereignis – der React-Zustand kann beim schnellen Tippen nachhinken. */
  function save(typed?: string) {
    if (!editing) return;
    const name = typed ?? editing.name;
    const problem = editing.id
      ? renameStorageLocation(householdId, editing.id, name)
      : addStorageLocation(householdId, name);
    if (problem) setEditing({ ...editing, name, problem });
    else setEditing(null);
  }

  function confirmDelete(id: string, name: string) {
    const count = countPantryAtLocation(id);
    Alert.alert(de.locations.deleteTitle(name), de.locations.deleteText(count), [
      { text: de.locations.cancel, style: 'cancel' },
      { text: de.locations.delete, style: 'destructive', onPress: () => deleteStorageLocation(id) },
    ]);
  }

  return (
    <ScrollView style={{ backgroundColor: theme.colors.background }}>
      <Text variant="bodyMedium" style={[styles.intro, { color: theme.colors.onSurfaceVariant }]}>
        {de.locations.intro}
      </Text>
      {locations.map((l, index) => (
        <List.Item
          key={l.id}
          title={l.name}
          onPress={() => setEditing({ id: l.id, name: l.name, problem: null })}
          accessibilityHint={de.locations.renameHint}
          right={() => (
            <View style={styles.buttons}>
              <IconButton
                icon="arrow-up"
                disabled={index === 0}
                accessibilityLabel={de.categories.moveUp(l.name)}
                onPress={() => saveLocationOrder(moveCategory(locations, l.id, -1))}
              />
              <IconButton
                icon="arrow-down"
                disabled={index === locations.length - 1}
                accessibilityLabel={de.categories.moveDown(l.name)}
                onPress={() => saveLocationOrder(moveCategory(locations, l.id, 1))}
              />
              <IconButton
                icon="delete-outline"
                accessibilityLabel={de.locations.deleteTitle(l.name)}
                onPress={() => confirmDelete(l.id, l.name)}
              />
            </View>
          )}
        />
      ))}
      <Button
        mode="contained-tonal"
        icon="plus"
        style={styles.add}
        onPress={() => setEditing({ id: null, name: '', problem: null })}
      >
        {de.locations.add}
      </Button>

      {editing ? (
        <Portal>
          <Dialog visible onDismiss={() => setEditing(null)}>
            <Dialog.Title>{editing.id ? de.locations.renameTitle : de.locations.add}</Dialog.Title>
            <Dialog.Content>
              <TextInput
                mode="outlined"
                autoFocus
                label={de.locations.nameLabel}
                value={editing.name}
                onChangeText={(name) => setEditing({ ...editing, name, problem: null })}
                onSubmitEditing={(e) => save(e.nativeEvent.text)}
              />
              {editing.problem ? (
                <HelperText type="error">{de.locations.problems[editing.problem]}</HelperText>
              ) : null}
            </Dialog.Content>
            <Dialog.Actions>
              <Button onPress={() => setEditing(null)}>{de.locations.cancel}</Button>
              <Button mode="contained" onPress={() => save()}>
                {de.locations.save}
              </Button>
            </Dialog.Actions>
          </Dialog>
        </Portal>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  intro: { padding: 16 },
  buttons: { flexDirection: 'row' },
  add: { margin: 16 },
});
