import { describe, expect, it } from '@jest/globals';

import {
  addDays,
  cleanFreeText,
  FREE_TEXT_MAX,
  groupPlan,
  isAfterSlot,
  leftoversDays,
  leftoversDefaultSlot,
  planDays,
  relativeDay,
  shortDate,
  weekday,
  type Meal,
} from '../mealPlan';

// Sonntag, 20.12.2026, abends
const today = new Date(2026, 11, 20, 21, 30);

describe('addDays', () => {
  it('rechnet über Monats- und Jahresgrenzen', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('bleibt bei der Sommerzeit-Umstellung auf dem Kalendertag', () => {
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addDays('2027-10-31', 1)).toBe('2027-11-01');
  });
});

describe('planDays', () => {
  it('zeigt 7 Tage ab heute', () => {
    const days = planDays(today, 0);
    expect(days).toHaveLength(7);
    expect(days[0]).toBe('2026-12-20');
    expect(days[6]).toBe('2026-12-26');
  });

  it('blättert wochenweise vor und zurück', () => {
    expect(planDays(today, 1)[0]).toBe('2026-12-27');
    expect(planDays(today, -1)[0]).toBe('2026-12-13');
  });
});

describe('Anzeige von Tagen', () => {
  it('kennt Wochentag und Kurzdatum', () => {
    expect(weekday('2026-12-20')).toBe(0);
    expect(weekday('2026-12-21')).toBe(1);
    expect(shortDate('2026-01-05')).toBe('05.01.');
  });

  it('erkennt heute, morgen und gestern', () => {
    expect(relativeDay('2026-12-20', today)).toBe('today');
    expect(relativeDay('2026-12-21', today)).toBe('tomorrow');
    expect(relativeDay('2026-12-19', today)).toBe('yesterday');
    expect(relativeDay('2026-12-22', today)).toBeNull();
  });
});

describe('cleanFreeText', () => {
  it('trimmt und fasst Leerraum zusammen', () => {
    expect(cleanFreeText('  Pizza   bestellen \n')).toBe('Pizza bestellen');
  });

  it('gibt bei leerem Text null zurück', () => {
    expect(cleanFreeText('   ')).toBeNull();
  });

  it('kürzt auf die Grenze der Datenbank', () => {
    expect(cleanFreeText('x'.repeat(300))).toHaveLength(FREE_TEXT_MAX);
  });
});

describe('groupPlan', () => {
  const entry = (id: string, date: string, meal: Meal, createdAt: string) => ({
    id,
    date,
    meal,
    createdAt,
  });

  it('legt jeden Tag an und sortiert Einträge nach Mahlzeit und Eintragszeit', () => {
    const days = ['2026-12-20', '2026-12-21'];
    const plan = groupPlan(
      [
        entry('b', '2026-12-20', 'dinner', '2026-12-18T10:00:00Z'),
        entry('a', '2026-12-20', 'dinner', '2026-12-17T10:00:00Z'),
        entry('c', '2026-12-20', 'lunch', '2026-12-19T10:00:00Z'),
      ],
      days,
    );
    expect(plan.map((d) => d.date)).toEqual(days);
    expect(plan[0].lunch.map((e) => e.id)).toEqual(['c']);
    expect(plan[0].dinner.map((e) => e.id)).toEqual(['a', 'b']);
    expect(plan[1]).toEqual({ date: '2026-12-21', lunch: [], dinner: [] });
  });

  it('lässt Einträge außerhalb der angezeigten Tage weg', () => {
    const plan = groupPlan(
      [entry('x', '2027-01-10', 'lunch', '2026-12-18T10:00:00Z')],
      ['2026-12-20'],
    );
    expect(plan[0].lunch).toEqual([]);
  });
});

describe('Reste', () => {
  it('schlägt den Folgetag zur selben Mahlzeit vor, auch über den Monatswechsel', () => {
    expect(leftoversDefaultSlot({ date: '2026-12-20', meal: 'dinner' })).toEqual({
      date: '2026-12-21',
      meal: 'dinner',
    });
    expect(leftoversDefaultSlot({ date: '2026-12-31', meal: 'lunch' })).toEqual({
      date: '2027-01-01',
      meal: 'lunch',
    });
  });

  it('erlaubt nur Zeitpunkte nach dem Kochen', () => {
    const cooked = { date: '2026-12-20', meal: 'lunch' as Meal };
    expect(isAfterSlot({ date: '2026-12-20', meal: 'dinner' }, cooked)).toBe(true);
    expect(isAfterSlot({ date: '2026-12-21', meal: 'lunch' }, cooked)).toBe(true);
    expect(isAfterSlot({ date: '2026-12-20', meal: 'lunch' }, cooked)).toBe(false);
    expect(isAfterSlot({ date: '2026-12-19', meal: 'dinner' }, cooked)).toBe(false);
    expect(
      isAfterSlot({ date: '2026-12-20', meal: 'lunch' }, { date: '2026-12-20', meal: 'dinner' }),
    ).toBe(false);
  });

  it('bietet ab dem Kochtag zwei Wochen zur Wahl', () => {
    const days = leftoversDays('2026-12-20');
    expect(days).toHaveLength(14);
    expect(days[0]).toBe('2026-12-20');
    expect(days[13]).toBe('2027-01-02');
  });
});
