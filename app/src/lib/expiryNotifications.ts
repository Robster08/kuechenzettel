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
  remainingReminderItems,
  updateReminded,
  type PlannedReminder,
  type ReminderItem,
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

const content = (items: ReminderItem[], at: number) => ({
  title: de.reminders.title(items.length),
  body: de.reminders.body(items),
  data: { url: PANTRY_URL, at, keys: items.map((i) => i.key) },
});

/**
 * Nimmt fällige Erinnerungen zurück, deren Artikel nicht mehr da sind – ob schon angezeigt oder
 * von Android noch nicht zugestellt. Sind andere Artikel darin noch da, bleibt sie gekürzt stehen.
 */
async function withdrawOutdated(entries: PlanInput['entries'], now: Date): Promise<void> {
  const update = async (request: Notifications.NotificationRequest, shown: boolean) => {
    const { at, keys, url } = request.content.data ?? {};
    if (url !== PANTRY_URL || typeof at !== 'number' || !Array.isArray(keys)) return;
    if (at > now.getTime()) return; // Künftiges plant `reschedule` neu.
    const items = remainingReminderItems(keys as ReminderKey[], entries, now);
    if (items === null) return;
    if (!shown) await Notifications.cancelScheduledNotificationAsync(request.identifier);
    if (items.length === 0) {
      if (shown) await Notifications.dismissNotificationAsync(request.identifier);
      return;
    }
    // Gleiche Kennung: ersetzt die angezeigte Meldung.
    await Notifications.scheduleNotificationAsync({
      identifier: request.identifier,
      content: content(items, at),
      trigger: { channelId: CHANNEL_ID },
    });
  };
  // Zuerst die wartenden: Wird eine währenddessen zugestellt, steht sie danach bei den angezeigten.
  for (const request of await Notifications.getAllScheduledNotificationsAsync()) {
    await update(request, false);
  }
  for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
    await update(request, true);
  }
}

/** Läufe nacheinander: Überlappende könnten sonst veraltete Erinnerungen stehen lassen. */
let queue: Promise<void> = Promise.resolve();

export function syncReminders(input: PlanInput): Promise<void> {
  const run = queue.then(() => reschedule(input));
  queue = run.catch(() => {
    lastPlan = '';
  });
  return queue;
}

async function reschedule({ entries, enabled, hour }: PlanInput): Promise<void> {
  const now = new Date();
  await withdrawOutdated(entries, now);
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
      content: content(reminder.items, at),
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
      void syncReminders({ entries, enabled, hour });
    }, 1000);
    const sub = AppState.addEventListener('change', (state) => {
      // Beim Öffnen: Neuer Tag, „heute“/„morgen“ verschiebt sich. Beim Verlassen: Wer die App
      // gleich nach einer Änderung schließt, wartet die Sekunde oben nicht ab.
      if (state !== 'inactive') void syncReminders({ entries, enabled, hour });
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
