import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chip, Dialog, HelperText, Portal, Text, TextInput } from 'react-native-paper';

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

type Props = {
  itemName: string;
  note: string | null;
  suggestedUnit: Unit;
  /** Neue Spezifikation (null = keine) und die gewählte Einheit (zum Merken). */
  onSave: (note: string | null, unit: Unit | null) => void;
  onDismiss: () => void;
};

/**
 * Mengenauswahl: Einheit wählen, dann eine Schnellwahl antippen (speichert sofort) oder eine
 * eigene Zahl eingeben. Freitext aus der Spezifikation („Bio“) bleibt als Notiz erhalten.
 * Nur rendern, solange er offen ist (mit `key` je Eintrag).
 */
export function QuantityDialog({ itemName, note, suggestedUnit, onSave, onDismiss }: Props) {
  // Eingehängt wird der Dialog erst beim Öffnen – der Anfangszustand kommt aus der Spezifikation.
  const [initial] = useState(() => parseQuantity(note));
  const [unit, setUnit] = useState<Unit>(initial.quantity?.unit ?? suggestedUnit);
  const [amount, setAmount] = useState(initial.quantity?.amount ?? '');
  const [rest, setRest] = useState(initial.rest ?? '');
  const [error, setError] = useState(false);

  function save(value: string) {
    if (!isValidAmount(value)) {
      setError(true);
      return;
    }
    const quantity: Quantity = { amount: value.trim().replace('.', ','), unit };
    onSave(formatNote(quantity, rest), unit);
  }

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>{de.quantity.title(itemName)}</Dialog.Title>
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
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={() => onSave(formatNote(null, rest), null)}>{de.quantity.clear}</Button>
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
});
