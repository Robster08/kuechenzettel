import { router } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useMemo } from 'react';
import { Image, StyleSheet } from 'react-native';
import { Button, Dialog, Portal, Text, useTheme } from 'react-native-paper';

import { sharedContent } from '@/domain/sharedText';
import { de } from '@/lib/de';
import { setPendingShare } from '@/lib/pendingShare';

/**
 * Teilen aus anderen Apps (M3b Schritt 3): fragt, ob der geteilte Text ein Rezept ist oder auf
 * die Einkaufsliste soll, und übergibt ihn an den jeweiligen Import (KI, ohne Netz Parser).
 * Nur ein Link (typisch für Instagram) → neues Rezept mit dem Link als Quelle. Ein Bild
 * (Screenshot, Foto) liest die KI im jeweiligen Import.
 * Wird erst angezeigt, wenn angemeldet und ein Haushalt da ist; bis dahin wartet der Inhalt.
 */
export function ShareDialog() {
  const theme = useTheme();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const content = useMemo(
    () =>
      hasShareIntent
        ? sharedContent({
            text: shareIntent.text,
            webUrl: shareIntent.webUrl,
            title: shareIntent.meta?.title,
            files: shareIntent.files,
          })
        : null,
    [hasShareIntent, shareIntent],
  );
  if (!content) return null;

  function open(target: 'recipe' | 'list') {
    if (!content) return;
    setPendingShare(content, target);
    resetShareIntent();
    // Rezept: immer ein neues Formular; Liste: zum Listen-Tab, dort öffnet sich der Import.
    if (target === 'recipe') router.push('/recipe-form');
    else router.navigate('/');
  }

  return (
    <Portal>
      <Dialog visible onDismiss={() => resetShareIntent()}>
        <Dialog.Title>{de.share.title}</Dialog.Title>
        <Dialog.Content style={styles.content}>
          {content.image ? (
            <Image
              source={{ uri: content.image.uri }}
              style={styles.image}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
          ) : (
            <Text
              variant="bodyMedium"
              numberOfLines={4}
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {content.text}
            </Text>
          )}
          <Text variant="bodyMedium">
            {content.image
              ? de.share.imageQuestion
              : content.linkOnly
                ? de.share.linkOnly
                : de.share.question}
          </Text>
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={() => resetShareIntent()}>{de.share.cancel}</Button>
          {content.linkOnly ? null : (
            <Button onPress={() => open('list')}>{de.share.toList}</Button>
          )}
          <Button mode="contained" onPress={() => open('recipe')}>
            {de.share.asRecipe}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12 },
  image: { width: '100%', height: 200 },
});
