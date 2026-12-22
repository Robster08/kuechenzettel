import { useSyncExternalStore } from 'react';

import type { SharedContent } from '@/domain/sharedText';

export type ShareTarget = 'recipe' | 'list' | 'receipt';

/**
 * Übergabe eines geteilten Inhalts vom Teilen-Dialog an das Ziel (Rezeptformular, Liste oder Kassenbon).
 * Bewusst kein Routen-Parameter: geteilte Texte können lang sein. Das Ziel holt den Inhalt ab
 * bzw. räumt ihn nach dem Import weg.
 */
let pending: { content: SharedContent; target: ShareTarget } | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setPendingShare(content: SharedContent, target: ShareTarget) {
  pending = { content, target };
  emit();
}

/** Inhalt für dieses Ziel abholen (danach ist er weg); null, wenn keiner wartet. */
export function takePendingShare(target: ShareTarget): SharedContent | null {
  if (pending?.target !== target) return null;
  const { content } = pending;
  pending = null;
  // Abgeholt wird beim ersten Rendern des Ziels – andere Screens erst danach benachrichtigen.
  queueMicrotask(emit);
  return content;
}

export function clearPendingShare() {
  if (!pending) return;
  pending = null;
  emit();
}

/** Wartender Inhalt für dieses Ziel; ändert sich, sobald etwas geteilt oder weggeräumt wird. */
export function usePendingShare(target: ShareTarget): SharedContent | null {
  const current = useSyncExternalStore(subscribe, () => pending);
  return current?.target === target ? current.content : null;
}
