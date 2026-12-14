/**
 * Einstellungen dieses Geräts (nicht synchronisiert), gespeichert in localStorage (expo-sqlite).
 * Mehrere Screens lesen sie gleichzeitig – Änderungen erreichen alle über useSyncExternalStore.
 */
import { useSyncExternalStore } from 'react';

const KEY_SHOW_ADDED_BY = 'kuechenzettel.pref.showAddedBy';

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readShowAddedBy(): boolean {
  return localStorage.getItem(KEY_SHOW_ADDED_BY) !== 'false';
}

/** Farbpunkt „wer hat’s hinzugefügt“ anzeigen (B9) – Standard: an. */
export function useShowAddedBy(): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(subscribe, readShowAddedBy);
  const set = (next: boolean) => {
    localStorage.setItem(KEY_SHOW_ADDED_BY, String(next));
    listeners.forEach((l) => l());
  };
  return [value, set];
}
