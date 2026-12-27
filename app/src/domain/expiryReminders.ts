/**
 * MHD-Erinnerungen (V4): Welche Benachrichtigung kommt an welchem Tag?
 *
 * Je Vorratseintrag genau eine Erinnerung – am Tag vor dem MHD („morgen“). Ist dieser Tag schon
 * vorbei (MHD erst heute eingetragen oder Uhrzeit verpasst), am MHD selbst („heute“), sonst gar
 * nicht: Abgelaufenes zeigt der Vorrat ohnehin rot an. Artikel desselben Tages kommen in eine
 * Benachrichtigung. Leere Einträge brauchen keine Erinnerung. Wurde an einen Eintrag (mit diesem
 * MHD) schon erinnert, kommt er nicht noch einmal – sonst gäbe es nach dem „morgen“ am Vortag beim
 * nächsten Neuplanen noch ein „heute“.
 */
import { addDays } from './mealPlan';
import { daysUntil, toIsoDate, type PantryEntry } from './pantry';

/** So weit im Voraus wird geplant; die App plant bei jeder Vorratsänderung neu. */
export const REMINDER_HORIZON_DAYS = 14;

/** Eintrag und MHD: Ein geändertes MHD gilt als neue Erinnerung. */
export type ReminderKey = string;
export type ReminderItem = { key: ReminderKey; name: string; daysLeft: 0 | 1 };
export type ExpiryReminder = { date: string; items: ReminderItem[] };

type ReminderEntry = Pick<PantryEntry, 'id' | 'itemName' | 'status' | 'bestBefore'>;

/** Schlüssel eines Eintrags, an den erinnert werden kann; null ohne MHD oder wenn er leer ist. */
function reminderKey(entry: ReminderEntry): ReminderKey | null {
  const bestBefore = /^\d{4}-\d{2}-\d{2}/.exec(entry.bestBefore ?? '')?.[0];
  return bestBefore && entry.status !== 'empty' ? `${entry.id}|${bestBefore}` : null;
}

/**
 * Erinnerungen ab `firstDay` (JJJJ-MM-TT): heute, wenn die Uhrzeit der Erinnerung noch kommt,
 * sonst morgen. Ergebnis nach Datum sortiert, je Tag „heute“ vor „morgen“, dann alphabetisch.
 */
export function planExpiryReminders(
  entries: ReminderEntry[],
  firstDay: string,
  alreadyReminded: ReadonlySet<ReminderKey> = new Set(),
  horizonDays = REMINDER_HORIZON_DAYS,
): ExpiryReminder[] {
  const lastDay = addDays(firstDay, horizonDays - 1);
  const byDay = new Map<string, ReminderItem[]>();
  for (const entry of entries) {
    const key = reminderKey(entry);
    if (!key || alreadyReminded.has(key)) continue;
    const bestBefore = key.slice(-10);
    const dayBefore = addDays(bestBefore, -1);
    let date: string;
    if (dayBefore >= firstDay) date = dayBefore;
    else if (bestBefore >= firstDay) date = bestBefore;
    else continue;
    if (date > lastDay) continue;
    const items = byDay.get(date) ?? [];
    items.push({ key, name: entry.itemName, daysLeft: date === bestBefore ? 0 : 1 });
    byDay.set(date, items);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, items]) => ({
      date,
      items: items.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name, 'de')),
    }));
}

/**
 * Was von einer fälligen Benachrichtigung noch stimmt: `null` = alles, sie bleibt unverändert.
 * Sonst die übrigen Artikel (leer = Benachrichtigung zurücknehmen). Weg fällt, was nicht mehr im
 * Vorrat oder leer ist oder ein anderes MHD hat. Muss sie ohnehin neu geschrieben werden, fällt
 * auch Abgelaufenes heraus – „heute“ oder „morgen“ stimmte dafür nicht mehr.
 */
export function remainingReminderItems(
  keys: ReminderKey[],
  entries: ReminderEntry[],
  today: Date,
): ReminderItem[] | null {
  const inStock = new Map<ReminderKey, ReminderEntry>();
  for (const entry of entries) {
    const key = reminderKey(entry);
    if (key) inStock.set(key, entry);
  }
  if (keys.every((key) => inStock.has(key))) return null;
  return keys.flatMap((key) => {
    const entry = inStock.get(key);
    const days = entry?.bestBefore ? daysUntil(entry.bestBefore, today) : null;
    return entry && (days === 0 || days === 1)
      ? [{ key, name: entry.itemName, daysLeft: days }]
      : [];
  });
}

/** Erster Tag, an dem noch erinnert werden kann: heute, falls die Uhrzeit noch nicht vorbei ist. */
export function firstReminderDay(now: Date, hour: number): string {
  const today = toIsoDate(now);
  return now.getHours() < hour ? today : addDays(today, 1);
}

/** Eine geplante Benachrichtigung: Zeitpunkt (ms) und die Einträge darin. */
export type PlannedReminder = { at: number; keys: ReminderKey[] };

/**
 * Bereits fällige Benachrichtigungen gelten als zugestellt: ihre Einträge zu `reminded` hinzufügen.
 * Einträge, deren MHD vor heute liegt, fallen heraus (an sie wird ohnehin nicht mehr erinnert).
 */
export function updateReminded(
  reminded: ReminderKey[],
  planned: PlannedReminder[],
  now: Date,
): ReminderKey[] {
  const today = toIsoDate(now);
  const due = planned.filter((p) => p.at <= now.getTime()).flatMap((p) => p.keys);
  return [...new Set([...reminded, ...due])].filter((key) => (key.split('|')[1] ?? '') >= today);
}
