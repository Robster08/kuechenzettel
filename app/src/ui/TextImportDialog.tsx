import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Dialog, HelperText, Portal, Text, TextInput, useTheme } from 'react-native-paper';

/** Texte des Blatts – je Verwendung (Rezept, Einkaufsliste) aus `de.ts`. */
export type TextImportTexts = {
  title: string;
  hint: string;
  label: string;
  tip?: string;
  busy: string;
  nothing: string;
  apply: string;
  cancel: string;
};

type Props = {
  texts: TextImportTexts;
  /** Text übernehmen; false = darin wurde nichts erkannt (Blatt bleibt offen). */
  onImport: (text: string) => Promise<boolean>;
  onDismiss: () => void;
};

/**
 * Blatt „… aus Text“ (M3b): Text von Instagram, ChatGPT, Claude oder aus einem Chat einfügen.
 * Erkannt wird per KI (`src/lib/ai.ts`), ohne Netz mit dem Parser; das Ergebnis wird danach
 * geprüft (Rezeptformular bzw. Vorschau der Einkaufsliste). Während der Erkennung (einige
 * Sekunden) ist das Blatt gesperrt.
 */
export function TextImportDialog({ texts, onImport, onDismiss }: Props) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [nothingFound, setNothingFound] = useState(false);
  const [busy, setBusy] = useState(false);

  async function apply() {
    setBusy(true);
    const found = await onImport(text);
    setBusy(false);
    setNothingFound(!found);
  }

  return (
    <Portal>
      <Dialog visible dismissable={!busy} onDismiss={onDismiss}>
        <Dialog.Title>{texts.title}</Dialog.Title>
        <Dialog.Content style={styles.content}>
          <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {texts.hint}
          </Text>
          <TextInput
            mode="outlined"
            multiline
            autoFocus
            editable={!busy}
            label={texts.label}
            value={text}
            onChangeText={(value) => {
              setText(value);
              setNothingFound(false);
            }}
            style={styles.input}
          />
          {busy ? <HelperText type="info">{texts.busy}</HelperText> : null}
          {nothingFound ? <HelperText type="error">{texts.nothing}</HelperText> : null}
          {texts.tip ? (
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {texts.tip}
            </Text>
          ) : null}
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss} disabled={busy}>
            {texts.cancel}
          </Button>
          <Button
            mode="contained"
            loading={busy}
            disabled={busy || text.trim() === ''}
            onPress={() => void apply()}
          >
            {texts.apply}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12 },
  input: { maxHeight: 220 },
});
