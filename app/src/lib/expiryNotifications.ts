/**
 * MHD-Erinnerungen als lokale Benachrichtigung (V4) – ohne Server und ohne Push: Die App plant
 * die Benachrichtigungen der nächsten Tage auf dem Gerät (`expo-notifications`) und plant neu,
 * sobald sich der Vorrat ändert (auch durch den Abgleich mit dem anderen Handy) oder die App
 * wieder in den Vordergrund kommt. Wird die App tagelang nicht geöffnet, gilt der letzte Plan.
 */
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import {
  firstReminderDay,
  planExpiryReminders,
  updateReminded,
  type PlannedReminder,
  type ReminderKey,
} from '@/domain/expiryReminders';
import { usePantryItems } from '@/db/pantry';
import { de } from '@/lib/de';
import { useExpiryReminder } from '@/lib/preferences';

const CHANNEL_ID = 'expiry';
/** Ziel beim Antippen: der Vorrat. */
const PANTRY_URL = '/pantry';

// Auch bei offener App anzeigen (ohne Ton – man sieht den Vorrat ja gerade).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: de.reminders.channel,
    importance: AndroidImportance.DEFAULT,
  });
}

/** Fragt (falls nötig) nach der Erlaubnis; Android zeigt die Abfrage erst, wenn es einen Kanal gibt. */
export async function requestReminderPermission(): Promise<boolean> {
  await ensureChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

type PlanInput = {
  entries: Parameters<typeof planExpiryReminders>[0];
  enabled: boolean;
  hour: number;
};

/** Zuletzt geplanter Stand – gleiche Pläne nicht bei jedem Rendern neu eintragen. */
let lastPlan = '';

// Auf dem Gerät gemerkt: was geplant ist und an welche Einträge schon erinnert wurde.
const KEY_PLANNED = 'kuechenzettel.reminders.planned';
const KEY_REMINDED = 'kuechenzettel.reminders.reminded';

function readJson<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

async function reschedule({ entries, enabled, hour }: PlanInput): Promise<void> {
  const now = new Date();
  const planned = readJson<PlannedReminder[]>(KEY_PLANNED, []);
  const reminded = updateReminded(readJson<ReminderKey[]>(KEY_REMINDED, []), planned, now);
  localStorage.setItem(KEY_REMINDED, JSON.stringify(reminded));
  const reminders = enabled
    ? planExpiryReminders(entries, firstReminderDay(now, hour), new Set(reminded))
    : [];
  const key = JSON.stringify({ hour, reminders });
  if (key === lastPlan) return;
  lastPlan = key;

  // Nur Künftiges stornieren: Eine fällige Erinnerung darf Android noch bis zu einer Stunde
  // später zustellen („bestEffort“) – die soll nicht verloren gehen. Ohne Zeitpunkt = Altlast.
  for (const request of await Notifications.getAllScheduledNotificationsAsync()) {
    const at = request.content.data?.at;
    if (typeof at !== 'number' || at > now.getTime()) {
      await Notifications.cancelScheduledNotificationAsync(request.identifier);
    }
  }
  const stored: PlannedReminder[] = [];
  if (reminders.length > 0) await ensureChannel();
  for (const reminder of reminders) {
    const [y, m, d] = reminder.date.split('-').map(Number);
    const at = new Date(y, m - 1, d, hour, 0).getTime();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: de.reminders.title(reminder.items.length),
        body: de.reminders.body(reminder.items),
        data: { url: PANTRY_URL, at },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: CHANNEL_ID,
      },
    });
    stored.push({ at, keys: reminder.items.map((i) => i.key) });
  }
  localStorage.setItem(KEY_PLANNED, JSON.stringify(stored));
}

/** Hält die geplanten Erinnerungen aktuell und öffnet beim Antippen den Vorrat. */
export function useExpiryNotifications(householdId: string): void {
  const entries = usePantryItems(householdId);
  const [{ enabled, hour }] = useExpiryReminder();

  useEffect(() => {
    // Kurz warten: Abhaken und Sync ändern oft mehrere Einträge hintereinander.
    const timer = setTimeout(() => {
      reschedule({ entries, enabled, hour }).catch(() => {
        lastPlan = '';
      });
    }, 1000);
    const sub = AppState.addEventListener('change', (state) => {
      // Neuer Tag seit dem letzten Öffnen: „heute“/„morgen“ verschiebt sich.
      if (state === 'active') reschedule({ entries, enabled, hour }).catch(() => undefined);
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [entries, enabled, hour]);

  useEffect(() => {
    const open = (response: Notifications.NotificationResponse | null) => {
      const url = response?.notification.request.content.data?.url;
      if (url !== PANTRY_URL) return;
      router.navigate(PANTRY_URL);
      Notifications.clearLastNotificationResponse();
    };
    // Kaltstart durch Antippen, danach jedes weitere Antippen.
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);
}
