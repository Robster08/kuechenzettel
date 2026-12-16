import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Dialog, HelperText, Portal, Text, TextInput, useTheme } from 'react-native-paper';

import { de } from '@/lib/de';

type Props = {
  /** Text übernehmen; false = darin wurde kein Rezept erkannt (Blatt bleibt offen). */
  onImport: (text: string) => boolean;
  onDismiss: () => void;
};

/**
 * Blatt „Rezept aus Text“ (M3b): Text von Instagram, ChatGPT oder Claude einfügen. Erkannt wird
 * in `src/domain/recipeText.ts`; das Ergebnis landet im Formular und wird dort geprüft.
 */
export function RecipeTextDialog({ onImport, onDismiss }: Props) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [nothingFound, setNothingFound] = useState(false);

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss}>
        <Dialog.Title>{de.recipeForm.fromTextTitle}</Dialog.Title>
        <Dialog.Content style={styles.content}>
          <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {de.recipeForm.fromTextHint}
          </Text>
          <TextInput
            mode="outlined"
            multiline
            autoFocus
            label={de.recipeForm.fromTextLabel}
            value={text}
            onChangeText={(value) => {
              setText(value);
              setNothingFound(false);
            }}
            style={styles.input}
          />
          {nothingFound ? (
            <HelperText type="error">{de.recipeForm.fromTextNothing}</HelperText>
          ) : null}
          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
            {de.recipeForm.fromTextTip}
          </Text>
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{de.recipeForm.cancel}</Button>
          <Button
            mode="contained"
            disabled={text.trim() === ''}
            onPress={() => setNothingFound(!onImport(text))}
          >
            {de.recipeForm.fromTextApply}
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
