import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { syncReminders } from '../expiryNotifications';

type Request = { identifier: string; content: { body: string; data: Record<string, unknown> } };

/** Nachbau der Android-Seite: geplante und angezeigte Benachrichtigungen. */
const mockScheduled = new Map<string, Request>();
const mockPresented = new Map<string, Request>();

jest.mock('expo-router', () => ({ router: {} }));
jest.mock('@/db/pantry', () => ({ usePantryItems: () => [] }));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: () => undefined,
  setNotificationChannelAsync: async () => null,
  getAllScheduledNotificationsAsync: async () => [...mockScheduled.values()],
  getPresentedNotificationsAsync: async () =>
    [...mockPresented.values()].map((request) => ({ request })),
  cancelScheduledNotificationAsync: async (id: string) => void mockScheduled.delete(id),
  dismissNotificationAsync: async (id: string) => void mockPresented.delete(id),
  scheduleNotificationAsync: async (input: {
    identifier?: string;
    content: Request['content'];
    trigger: { type?: string };
  }) => {
    const identifier = input.identifier ?? `neu-${mockScheduled.size}`;
    const target = input.trigger.type === 'date' ? mockScheduled : mockPresented;
    target.set(identifier, { identifier, content: input.content });
    return identifier;
  },
}));

// In der App stellt expo-sqlite `localStorage` bereit.
const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  },
});

const entry = (id: string, bestBefore: string, status: 'available' | 'empty' = 'available') => ({
  id,
  itemName: id,
  status,
  bestBefore,
});
const sync = (...entries: ReturnType<typeof entry>[]) =>
  syncReminders({ entries, enabled: true, hour: 8 });
const bodies = (map: Map<string, Request>) => [...map.values()].map((r) => r.content.body);

describe('MHD-Benachrichtigungen auf dem Gerät', () => {
  beforeEach(async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 23, 7) });
    storage.clear();
    mockScheduled.clear();
    mockPresented.clear();
    await sync();
    await sync(entry('Gurke', '2026-12-24'), entry('Milch', '2026-12-24'));
    expect(bodies(mockScheduled)).toEqual(['Gurke (morgen), Milch (morgen)']);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const deliver = () => {
    for (const [id, request] of mockScheduled) mockPresented.set(id, request);
    mockScheduled.clear();
  };

  it('plant ohne den Artikel neu, sobald er leer ist', async () => {
    await sync(entry('Gurke', '2026-12-24', 'empty'), entry('Milch', '2026-12-24'));
    expect(bodies(mockScheduled)).toEqual(['Milch (morgen)']);
  });

  it('kürzt eine angezeigte Meldung und nimmt sie zurück, wenn nichts mehr da ist', async () => {
    jest.setSystemTime(new Date(2026, 11, 23, 9));
    deliver();
    await sync(entry('Milch', '2026-12-24'));
    expect(bodies(mockPresented)).toEqual(['Milch (morgen)']);
    await sync(entry('Milch', '2026-12-24', 'empty'));
    expect(mockPresented.size).toBe(0);
    expect(mockScheduled.size).toBe(0);
  });

  it('storniert eine fällige, noch nicht zugestellte Meldung', async () => {
    jest.setSystemTime(new Date(2026, 11, 23, 8, 20));
    await sync();
    expect(mockScheduled.size).toBe(0);
    expect(mockPresented.size).toBe(0);
  });

  it('lässt eine fällige Meldung in Ruhe, solange alles noch da ist', async () => {
    jest.setSystemTime(new Date(2026, 11, 23, 8, 20));
    await sync(entry('Gurke', '2026-12-24'), entry('Milch', '2026-12-24'));
    expect(bodies(mockScheduled)).toEqual(['Gurke (morgen), Milch (morgen)']);
  });

  it('hinterlässt bei überlappenden Läufen nur den letzten Stand', async () => {
    await Promise.all([
      sync(entry('Gurke', '2026-12-25'), entry('Milch', '2026-12-26')),
      sync(entry('Milch', '2026-12-26')),
    ]);
    expect(bodies(mockScheduled)).toEqual(['Milch (morgen)']);
  });
});
