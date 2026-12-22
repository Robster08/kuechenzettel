import { File, Paths } from 'expo-file-system';

import { MAX_PDF_BYTES, pdfTextLines } from '@/domain/pdfText';
import { parseReceipt, type Receipt } from '@/domain/receipt';

/**
 * Kopie eines geteilten PDFs wegräumen. Nur im eigenen Cache: Den Pfad bestimmt die teilende App
 * mit, er könnte auf das Original oder sogar auf unsere Datenbank zeigen.
 */
export function discardSharedFile(uri: string): void {
  try {
    const file = new File(uri);
    const cache = `${Paths.cache.uri.replace(/\/+$/, '')}/`;
    const path = decodeURIComponent(file.uri);
    if (path.startsWith(cache) && !path.split('/').includes('..') && file.exists) file.delete();
  } catch {
    console.warn('Geteilte Datei nicht gelöscht');
  }
}

/**
 * Geteiltes Bon-PDF (Kopie im Cache der App) auf dem Gerät lesen. Null, wenn die Datei fehlt, zu
 * groß ist oder kein Bon in bekannter Form. Das PDF enthält Kartendaten: nichts davon ins Log, und
 * die Kopie wird nach dem Lesen gelöscht.
 */
export async function readReceipt(uri: string): Promise<Receipt | null> {
  try {
    const file = new File(uri);
    if (!file.exists || file.size > MAX_PDF_BYTES) return null;
    return parseReceipt(pdfTextLines(await file.bytes()));
  } catch {
    console.warn('Kassenbon nicht lesbar');
    return null;
  } finally {
    discardSharedFile(uri);
  }
}
