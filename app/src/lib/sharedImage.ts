import { File } from 'expo-file-system';

import type { SharedImage } from '@/domain/sharedText';

/** Größte Bilddatei, die an die KI geht (wie `MAX_IMAGE_BASE64` der Edge Function, ≈ 4,5 MB). */
const MAX_IMAGE_BYTES = 4_500_000;

/**
 * Geteiltes Bild (Kopie im Cache der App, von `expo-share-intent` angelegt) als Base64 für den
 * KI-Import lesen. Wirft, wenn die Datei fehlt oder zu groß ist.
 */
export async function readImage(image: SharedImage): Promise<{ data: string; mimeType: string }> {
  const file = new File(image.uri);
  if (!file.exists) throw new Error('Geteiltes Bild nicht gefunden');
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Geteiltes Bild zu groß');
  return { data: await file.base64(), mimeType: image.mimeType };
}
