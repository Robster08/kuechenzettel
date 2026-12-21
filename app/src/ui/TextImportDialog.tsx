import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import { Button, Dialog, HelperText, Portal, Text, TextInput, useTheme } from 'react-native-paper';

/** Texte des Blatts – je Verwendung (Rezept, Einkaufsliste) aus `de.ts`. */
export type TextImportTexts = {
  title: string;
  /** Titel, solange ein geteiltes Bild gezeigt wird. */
  imageTitle: string;
  hint: string;
  label: string;
  tip?: string;
  busy: string;
  /** Während ein geteiltes Bild gelesen wird. */
  imageBusy: string;
  /** Bild nicht lesbar (keine KI, nichts erkannt) – dann Text einfügen. */
  imageFailed: string;
  nothing: string;
  apply: string;
  cancel: string;
};

type Props = {
  texts: TextImportTexts;
  /**
   * Text übernehmen; false = darin wurde nichts erkannt, Text = eigene Meldung (z. B. Seite nicht
   * erreichbar). In beiden Fällen bleibt das Blatt offen.
   */
  onImport: (text: string) => Promise<boolean | string>;
  onDismiss: () => void;
  /** Vorausgefüllter Text (geteilt aus einer anderen App); wird sofort erkannt. */
  initialText?: string;
  /** Geteiltes Bild: wird gezeigt und sofort per KI gelesen (`onImportImage`). */
  image?: { uri: string };
  /** Bild lesen; false = nicht geklappt, dann wechselt das Blatt zur Texteingabe. */
  onImportImage?: () => Promise<boolean>;
  /** Geteilten Inhalt erst erkennen, wenn das true ist (Katalog geladen). Standard: true. */
  ready?: boolean;
};

/**
 * Blatt „… aus Text“ (M3b): Text von Instagram, ChatGPT, Claude oder aus einem Chat einfügen.
 * Erkannt wird per KI (`src/lib/ai.ts`), ohne Netz mit dem Parser; das Ergebnis wird danach
 * geprüft (Rezeptformular bzw. Vorschau der Einkaufsliste). Während der Erkennung (einige
 * Sekunden) ist das Blatt gesperrt.
 */
export function TextImportDialog({
  texts,
  onImport,
  onDismiss,
  initialText,
  image,
  onImportImage,
  ready = true,
}: Props) {
  const theme = useTheme();
  const [text, setText] = useState(initialText ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showImage, setShowImage] = useState(!!image && !!onImportImage);
  const [imageFailed, setImageFailed] = useState(false);

  async function apply(input = text) {
    setBusy(true);
    const result = await onImport(input);
    setBusy(false);
    setProblem(result === true ? null : result === false ? texts.nothing : result);
  }

  async function applyImage(read: () => Promise<boolean>) {
    setBusy(true);
    const found = await read();
    setBusy(false);
    if (!found) {
      setShowImage(false);
      setImageFailed(true);
    }
  }

  // Geteilter Inhalt: einmal erkennen, sobald `ready` (Katalog geladen), ohne dass erst
  // „Erkennen“ getippt werden muss – mit den Funktionen des aktuellen Renderns, damit sie den
  // geladenen Katalog sehen und nicht den leeren vom Öffnen.
  const startShared = useRef<() => void>(() => {});
  useEffect(() => {
    startShared.current = () => {
      if (image && onImportImage) void applyImage(onImportImage);
      else if (initialText?.trim()) void apply(initialText);
    };
  });
  const started = useRef(false);
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    startShared.current();
  }, [ready]);

  return (
    <Portal>
      <Dialog visible dismissable={!busy} onDismiss={onDismiss}>
        <Dialog.Title>{showImage ? texts.imageTitle : texts.title}</Dialog.Title>
        <Dialog.Content style={styles.content}>
          {showImage && image ? (
            <Image
              source={{ uri: image.uri }}
              style={styles.image}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
          ) : (
            <>
              <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                {texts.hint}
              </Text>
              {imageFailed ? <HelperText type="error">{texts.imageFailed}</HelperText> : null}
              <TextInput
                mode="outlined"
                multiline
                autoFocus={!initialText && !image}
                editable={!busy}
                label={texts.label}
                value={text}
                onChangeText={(value) => {
                  setText(value);
                  setProblem(null);
                }}
                style={styles.input}
              />
            </>
          )}
          {busy ? (
            <HelperText type="info">{showImage ? texts.imageBusy : texts.busy}</HelperText>
          ) : null}
          {problem ? <HelperText type="error">{problem}</HelperText> : null}
          {texts.tip && !showImage ? (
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
  image: { width: '100%', height: 260 },
});
