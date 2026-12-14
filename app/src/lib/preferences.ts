/**
 * Einstellungen dieses Geräts (nicht synchronisiert), gespeichert in localStorage (expo-sqlite).
 * Mehrere Screens lesen sie gleichzeitig – Änderungen erreichen alle über useSyncExternalStore.
 */
import { useSyncExternalStore } from 'react';

import { UNITS, type Unit } from '@/domain/quantity';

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

const KEY_UNITS = 'kuechenzettel.pref.units';

function readUnits(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEY_UNITS) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

/** Zuletzt gewählte Einheit je Artikel (auf diesem Gerät) – Vorschlag im Mengen-Dialog. */
export function rememberedUnit(itemId: string): Unit | null {
  const unit = readUnits()[itemId];
  return (UNITS as readonly string[]).includes(unit) ? (unit as Unit) : null;
}

export function rememberUnit(itemId: string, unit: Unit): void {
  localStorage.setItem(KEY_UNITS, JSON.stringify({ ...readUnits(), [itemId]: unit }));
}
