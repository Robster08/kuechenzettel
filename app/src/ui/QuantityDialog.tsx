import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
  Chip,
  Dialog,
  HelperText,
  Portal,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';

import {
  PRESETS,
  UNITS,
  formatNote,
  isValidAmount,
  parseQuantity,
  type Quantity,
  type Unit,
} from '@/domain/quantity';
import { de } from '@/lib/de';

/** Nur für Einträge, die schon auf der Liste stehen: Kategorie ändern und entfernen (B8). */
type EditOptions = {
  categories: { id: string; name: string }[];
  categoryId: string | null;
  /** Wird beim Speichern aufgerufen, falls eine andere Kategorie gewählt wurde. */
  onCategory: (categoryId: string | null) => void;
  onRemove: () => void;
};

type Props = {
  itemName: string;
  note: string | null;
  suggestedUnit: Unit;
  /** Neue Spezifikation (null = keine) und die gewählte Einheit (zum Merken). */
  onSave: (note: string | null, unit: Unit | null) => void;
  onDismiss: () => void;
  edit?: EditOptions;
};

/**
 * Mengenauswahl: Einheit wählen, dann eine Schnellwahl antippen (speichert sofort) oder eine
 * eigene Zahl eingeben. Freitext aus der Spezifikation („Bio“) bleibt als Notiz erhalten.
 * Für Einträge auf der Liste (`edit`) zusätzlich: Kategorie des Artikels und Entfernen.
 * Nur rendern, solange er offen ist (mit `key` je Eintrag).
 */
export function QuantityDialog({ itemName, note, suggestedUnit, onSave, onDismiss, edit }: Props) {
  const theme = useTheme();
  // Eingehängt wird der Dialog erst beim Öffnen – der Anfangszustand kommt aus der Spezifikation.
  const [initial] = useState(() => parseQuantity(note));
  const [unit, setUnit] = useState<Unit>(initial.quantity?.unit ?? suggestedUnit);
  const [amount, setAmount] = useState(initial.quantity?.amount ?? '');
  const [rest, setRest] = useState(initial.rest ?? '');
  const [error, setError] = useState(false);
  const [categoryId, setCategoryId] = useState(edit?.categoryId ?? null);

  /** Kategorie gehört zum Speichern dazu – Abbrechen verwirft auch sie. */
  function commit(newNote: string | null, newUnit: Unit | null) {
    if (edit && categoryId !== edit.categoryId) edit.onCategory(categoryId);
    onSave(newNote, newUnit);
  }

  function save(value: string) {
    // Leeres Feld = keine Menge (z. B. nur Notiz oder Kategorie geändert).
    if (!value.trim()) {
      commit(formatNote(null, rest), null);
      return;
    }
    if (!isValidAmount(value)) {
      setError(true);
      return;
    }
    const quantity: Quantity = { amount: value.trim().replace('.', ','), unit };
    commit(formatNote(quantity, rest), unit);
  }

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>
          {edit ? de.quantity.editTitle(itemName) : de.quantity.title(itemName)}
        </Dialog.Title>
        <Dialog.ScrollArea style={styles.area}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text variant="labelLarge">{de.quantity.unitLabel}</Text>
            <View style={styles.wrap}>
              {UNITS.map((u) => (
                <Chip
                  key={u}
                  selected={u === unit}
                  mode={u === unit ? 'flat' : 'outlined'}
                  onPress={() => setUnit(u)}
                >
                  {u}
                </Chip>
              ))}
            </View>

            <Text variant="labelLarge">{de.quantity.amountLabel}</Text>
            <View style={styles.wrap}>
              {PRESETS[unit].map((p) => (
                <Chip key={p} mode="outlined" onPress={() => save(p)}>
                  {`${p} ${unit}`}
                </Chip>
              ))}
            </View>

            <TextInput
              mode="outlined"
              dense
              label={de.quantity.customAmount}
              value={amount}
              onChangeText={(v) => {
                setAmount(v);
                setError(false);
              }}
              keyboardType="decimal-pad"
              right={<TextInput.Affix text={unit} />}
              onSubmitEditing={() => save(amount)}
            />
            {error ? <HelperText type="error">{de.quantity.invalidAmount}</HelperText> : null}

            <TextInput
              mode="outlined"
              dense
              label={de.quantity.restLabel}
              value={rest}
              onChangeText={setRest}
            />

            {edit ? (
              <>
                <Text variant="labelLarge">{de.quantity.categoryLabel}</Text>
                <View style={styles.wrap}>
                  {[...edit.categories, { id: null, name: de.shopping.other }].map((c) => (
                    <Chip
                      key={c.id ?? 'other'}
                      selected={c.id === categoryId}
                      mode={c.id === categoryId ? 'flat' : 'outlined'}
                      onPress={() => setCategoryId(c.id)}
                    >
                      {c.name}
                    </Chip>
                  ))}
                </View>
                <Button
                  icon="delete-outline"
                  textColor={theme.colors.error}
                  style={styles.remove}
                  onPress={edit.onRemove}
                >
                  {de.quantity.remove}
                </Button>
              </>
            ) : null}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={() => commit(formatNote(null, rest), null)}>{de.quantity.clear}</Button>
          <Button onPress={onDismiss}>{de.quantity.cancel}</Button>
          <Button mode="contained" onPress={() => save(amount)}>
            {de.quantity.save}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  area: { paddingHorizontal: 0 },
  content: { paddingHorizontal: 24, paddingVertical: 8, gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  remove: { alignSelf: 'flex-start', marginTop: 8 },
});
