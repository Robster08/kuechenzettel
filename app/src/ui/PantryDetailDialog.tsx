import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
  Chip,
  Dialog,
  Divider,
  HelperText,
  List,
  Portal,
  Switch,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';

import {
  BEST_BEFORE_PRESETS,
  bestBeforeFromPreset,
  bestBeforeInputText,
  formatBestBefore,
  parseBestBefore,
} from '@/domain/pantry';
import { de } from '@/lib/de';

type Props = {
  entry: {
    itemName: string;
    locationId: string | null;
    bestBefore: string | null;
    autoAddToList: boolean;
  };
  /** Letzter Kauf; die Menge ist nur mit Kassenbon bekannt. */
  lastPurchase: { purchasedAt: string; quantity: string | null } | null;
  locations: { id: string; name: string }[];
  today: Date;
  onLocation: (locationId: string | null) => void;
  onBestBefore: (bestBefore: string | null) => void;
  onAutoAddToList: (value: boolean) => void;
  onUntrack: () => void;
  onDismiss: () => void;
};

/**
 * Detailansicht eines Vorratseintrags (langes Drücken): Lagerort, MHD mit Schnellwahl und die
 * beiden Schalter je Artikel. Jede Änderung wird sofort gespeichert; `entry` kommt live aus der
 * Datenbank, daher zeigt der Dialog immer den aktuellen Stand.
 */
export function PantryDetailDialog({
  entry,
  lastPurchase,
  locations,
  today,
  onLocation,
  onBestBefore,
  onAutoAddToList,
  onUntrack,
  onDismiss,
}: Props) {
  const theme = useTheme();
  const [dateText, setDateText] = useState(() => bestBeforeInputText(entry.bestBefore));
  const [dateError, setDateError] = useState(false);

  function chooseBestBefore(value: string | null) {
    setDateText(bestBeforeInputText(value));
    setDateError(false);
    onBestBefore(value);
  }

  function submitDate() {
    if (!dateText.trim()) return chooseBestBefore(null);
    const parsed = parseBestBefore(dateText, today);
    if (!parsed) return setDateError(true);
    chooseBestBefore(parsed);
  }

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>{entry.itemName}</Dialog.Title>
        <Dialog.ScrollArea style={styles.area}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {lastPurchase ? (
              <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                {de.pantryDetails.lastPurchase(
                  new Date(lastPurchase.purchasedAt).toLocaleDateString('de-DE'),
                  lastPurchase.quantity,
                )}
              </Text>
            ) : null}
            <Text variant="labelLarge">{de.pantryDetails.location}</Text>
            <View style={styles.wrap}>
              {locations.map((l) => (
                <Chip
                  key={l.id}
                  selected={l.id === entry.locationId}
                  mode={l.id === entry.locationId ? 'flat' : 'outlined'}
                  onPress={() => onLocation(l.id)}
                >
                  {l.name}
                </Chip>
              ))}
              <Chip
                selected={entry.locationId === null}
                mode={entry.locationId === null ? 'flat' : 'outlined'}
                onPress={() => onLocation(null)}
              >
                {de.pantryDetails.noLocation}
              </Chip>
            </View>

            <Text variant="labelLarge">
              {entry.bestBefore
                ? `${de.pantryDetails.bestBefore}: ${formatBestBefore(entry.bestBefore, today)}`
                : de.pantryDetails.bestBefore}
            </Text>
            <View style={styles.wrap}>
              {BEST_BEFORE_PRESETS.map((p) => (
                <Chip
                  key={p}
                  mode="outlined"
                  onPress={() => chooseBestBefore(bestBeforeFromPreset(p, today))}
                >
                  {de.pantryDetails.presets[p]}
                </Chip>
              ))}
              {entry.bestBefore ? (
                <Chip mode="outlined" icon="close" onPress={() => chooseBestBefore(null)}>
                  {de.pantryDetails.removeBestBefore}
                </Chip>
              ) : null}
            </View>
            <TextInput
              mode="outlined"
              dense
              label={de.pantryDetails.dateLabel}
              value={dateText}
              onChangeText={(v) => {
                setDateText(v);
                setDateError(false);
              }}
              keyboardType="numbers-and-punctuation"
              onSubmitEditing={submitDate}
              right={<TextInput.Icon icon="check" onPress={submitDate} />}
            />
            {dateError ? (
              <HelperText type="error">{de.pantryDetails.invalidDate}</HelperText>
            ) : null}

            <Divider />
            <List.Item
              style={styles.switchRow}
              title={de.pantryDetails.neverAutoAdd}
              description={de.pantryDetails.neverAutoAddHint}
              descriptionNumberOfLines={2}
              onPress={() => onAutoAddToList(!entry.autoAddToList)}
              right={() => (
                <Switch
                  value={!entry.autoAddToList}
                  onValueChange={(never) => onAutoAddToList(!never)}
                />
              )}
            />
            <Button
              mode="text"
              icon="eye-off-outline"
              textColor={theme.colors.error}
              style={styles.untrack}
              onPress={onUntrack}
            >
              {de.pantryDetails.untrack}
            </Button>
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button mode="contained" onPress={onDismiss}>
            {de.pantryDetails.done}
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
  switchRow: { paddingHorizontal: 0 },
  untrack: { alignSelf: 'flex-start' },
});
