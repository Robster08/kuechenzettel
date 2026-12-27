import { describe, expect, it } from '@jest/globals';

import {
  firstReminderDay,
  planExpiryReminders,
  remainingReminderItems,
  updateReminded,
} from '../expiryReminders';
import type { PantryStatus } from '../shopping';

const entry = (
  itemName: string,
  bestBefore: string | null,
  status: PantryStatus = 'available',
) => ({ id: itemName.toLowerCase(), itemName, bestBefore, status });

/** Nur Name und „heute/morgen“ – der Schlüssel ist für die meisten Tests Nebensache. */
const short = (plan: ReturnType<typeof planExpiryReminders>) =>
  plan.map((r) => ({ date: r.date, items: r.items.map((i) => `${i.name} ${i.daysLeft}`) }));

describe('MHD-Erinnerungen planen', () => {
  it('erinnert am Tag vor dem MHD und bündelt Artikel desselben Tages', () => {
    const plan = planExpiryReminders(
      [
        entry('Gurke', '2026-12-24'),
        entry('Basilikum', '2026-12-24'),
        entry('Milch', '2026-12-26'),
      ],
      '2026-12-21',
    );
    expect(short(plan)).toEqual([
      { date: '2026-12-23', items: ['Basilikum 1', 'Gurke 1'] },
      { date: '2026-12-25', items: ['Milch 1'] },
    ]);
    expect(plan[0].items[0].key).toBe('basilikum|2026-12-24');
  });

  it('erinnert am MHD selbst, wenn der Vortag schon vorbei ist – „heute“ zuerst', () => {
    const plan = planExpiryReminders(
      [entry('Erdbeeren', '2026-12-21'), entry('Skyr', '2026-12-22')],
      '2026-12-21',
    );
    expect(short(plan)).toEqual([{ date: '2026-12-21', items: ['Erdbeeren 0', 'Skyr 1'] }]);
  });

  it('lässt Abgelaufenes, Leeres, Einträge ohne MHD und zu Fernes weg', () => {
    const plan = planExpiryReminders(
      [
        entry('Joghurt', '2026-12-20'),
        entry('Sahne', '2026-12-23', 'empty'),
        entry('Reis', null),
        entry('Karotten', '2027-01-10'),
        entry('Butter', '2026-12-25'),
      ],
      '2026-12-21',
      new Set(),
      7,
    );
    expect(short(plan)).toEqual([{ date: '2026-12-24', items: ['Butter 1'] }]);
  });

  it('erinnert nicht zweimal an denselben Eintrag – außer das MHD hat sich geändert', () => {
    const reminded = new Set(['erdbeeren|2026-12-23']);
    const plan = planExpiryReminders(
      [entry('Erdbeeren', '2026-12-23'), entry('Milch', '2026-12-24')],
      '2026-12-23',
      reminded,
    );
    expect(short(plan)).toEqual([{ date: '2026-12-23', items: ['Milch 1'] }]);
    const changed = planExpiryReminders([entry('Erdbeeren', '2026-12-25')], '2026-12-23', reminded);
    expect(short(changed)).toEqual([{ date: '2026-12-24', items: ['Erdbeeren 1'] }]);
  });

  it('beginnt heute, solange die Uhrzeit noch kommt, sonst morgen', () => {
    expect(firstReminderDay(new Date(2026, 11, 21, 7, 59), 8)).toBe('2026-12-21');
    expect(firstReminderDay(new Date(2026, 11, 21, 8, 0), 8)).toBe('2026-12-22');
    expect(firstReminderDay(new Date(2026, 11, 31, 20, 0), 18)).toBe('2027-01-01');
  });
});

describe('Fällige Erinnerung an den Vorrat anpassen', () => {
  const today = new Date(2026, 11, 23, 9);
  const keys = ['gurke|2026-12-24', 'milch|2026-12-23'];

  it('lässt sie unverändert, solange alles noch da ist', () => {
    const entries = [entry('Gurke', '2026-12-24', 'low'), entry('Milch', '2026-12-23')];
    expect(remainingReminderItems(keys, entries, today)).toBeNull();
  });

  it('kürzt um Leeres, Entferntes und Einträge mit anderem MHD', () => {
    const milk = [{ key: 'milch|2026-12-23', name: 'Milch', daysLeft: 0 }];
    const left = (...entries: ReturnType<typeof entry>[]) =>
      remainingReminderItems(keys, [...entries, entry('Milch', '2026-12-23')], today);
    expect(left(entry('Gurke', '2026-12-24', 'empty'))).toEqual(milk);
    expect(left()).toEqual(milk);
    expect(left(entry('Gurke', '2026-12-30'))).toEqual(milk);
  });

  it('bleibt leer, wenn nichts mehr da ist', () => {
    expect(remainingReminderItems(keys, [], today)).toEqual([]);
  });
});

describe('Bereits erinnerte Einträge merken', () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();

  it('übernimmt fällige Benachrichtigungen und vergisst Einträge mit vergangenem MHD', () => {
    const reminded = updateReminded(
      ['alt|2026-12-20', 'milch|2026-12-24'],
      [
        { at: at(22, 18), keys: ['erdbeeren|2026-12-23'] },
        { at: at(23, 18), keys: ['gurke|2026-12-24'] },
      ],
      new Date(2026, 11, 22, 19),
    );
    expect(reminded).toEqual(['milch|2026-12-24', 'erdbeeren|2026-12-23']);
  });
});
