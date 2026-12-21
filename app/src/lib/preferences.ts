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

const KEY_EXPIRY_DAYS = 'kuechenzettel.pref.expiryDays';
/** Wählbare Schwellen für „Läuft bald ab“ in Tagen. */
export const EXPIRY_DAY_OPTIONS = [1, 3, 7] as const;

function readExpiryDays(): number {
  const value = Number(localStorage.getItem(KEY_EXPIRY_DAYS));
  return (EXPIRY_DAY_OPTIONS as readonly number[]).includes(value) ? value : 3;
}

/** „Läuft bald ab“: MHD in höchstens so vielen Tagen (C4) – Standard: 3. */
export function useExpiryDays(): [number, (value: number) => void] {
  const value = useSyncExternalStore(subscribe, readExpiryDays);
  const set = (next: number) => {
    localStorage.setItem(KEY_EXPIRY_DAYS, String(next));
    listeners.forEach((l) => l());
  };
  return [value, set];
}

const KEY_PANTRY_GROUPING = 'kuechenzettel.pref.pantryGrouping';
export type PantryGrouping = 'location' | 'status';

function readPantryGrouping(): PantryGrouping {
  return localStorage.getItem(KEY_PANTRY_GROUPING) === 'status' ? 'status' : 'location';
}

/** Vorrat nach Lagerort oder nach Status gruppieren – das Gerät merkt sich die Wahl. */
export function usePantryGrouping(): [PantryGrouping, (value: PantryGrouping) => void] {
  const value = useSyncExternalStore(subscribe, readPantryGrouping);
  const set = (next: PantryGrouping) => {
    localStorage.setItem(KEY_PANTRY_GROUPING, next);
    listeners.forEach((l) => l());
  };
  return [value, set];
}

const KEY_SHOPPING_VIEW = 'kuechenzettel.pref.shoppingView';
export type ShoppingView = 'tiles' | 'list';

function readShoppingView(): ShoppingView {
  return localStorage.getItem(KEY_SHOPPING_VIEW) === 'list' ? 'list' : 'tiles';
}

/** Einkaufsliste als Kacheln oder kompakte Liste – Standard: Kacheln. */
export function useShoppingView(): [ShoppingView, (value: ShoppingView) => void] {
  const value = useSyncExternalStore(subscribe, readShoppingView);
  const set = (next: ShoppingView) => {
    localStorage.setItem(KEY_SHOPPING_VIEW, next);
    listeners.forEach((l) => l());
  };
  return [value, set];
}

const KEY_PLAN_VIEW = 'kuechenzettel.pref.planView';
export type PlanView = 'list' | 'calendar';

function readPlanView(): PlanView {
  return localStorage.getItem(KEY_PLAN_VIEW) === 'calendar' ? 'calendar' : 'list';
}

/** Wochenplan als Liste (Tageskarten) oder Kalender (Wochenraster) – Standard: Liste. */
export function usePlanView(): [PlanView, (value: PlanView) => void] {
  const value = useSyncExternalStore(subscribe, readPlanView);
  const set = (next: PlanView) => {
    localStorage.setItem(KEY_PLAN_VIEW, next);
    listeners.forEach((l) => l());
  };
  return [value, set];
}

const KEY_REMINDER = 'kuechenzettel.pref.expiryReminder';
/** Wählbare Uhrzeiten für die MHD-Erinnerung. */
export const REMINDER_HOUR_OPTIONS = [8, 12, 18] as const;
export type ExpiryReminderSetting = { enabled: boolean; hour: number };

function readReminder(): ExpiryReminderSetting {
  try {
    const raw = JSON.parse(
      localStorage.getItem(KEY_REMINDER) ?? '{}',
    ) as Partial<ExpiryReminderSetting>;
    const hour = (REMINDER_HOUR_OPTIONS as readonly number[]).includes(raw.hour ?? -1)
      ? (raw.hour as number)
      : 18;
    return { enabled: raw.enabled === true, hour };
  } catch {
    return { enabled: false, hour: 18 };
  }
}

let reminderCache: { raw: string | null; value: ExpiryReminderSetting } | null = null;

/** Gleiches Objekt, solange sich nichts geändert hat – sonst rendert useSyncExternalStore endlos. */
function readReminderStable(): ExpiryReminderSetting {
  const raw = localStorage.getItem(KEY_REMINDER);
  if (!reminderCache || reminderCache.raw !== raw) reminderCache = { raw, value: readReminder() };
  return reminderCache.value;
}

/** MHD-Erinnerung als Benachrichtigung (V4) – Standard: aus, 18 Uhr. */
export function useExpiryReminder(): [
  ExpiryReminderSetting,
  (value: ExpiryReminderSetting) => void,
] {
  const value = useSyncExternalStore(subscribe, readReminderStable);
  const set = (next: ExpiryReminderSetting) => {
    localStorage.setItem(KEY_REMINDER, JSON.stringify(next));
    listeners.forEach((l) => l());
  };
  return [value, set];
}
