import { describe, expect, it } from '@jest/globals';

import {
  HOUSEHOLD_NAME_MAX_LENGTH,
  householdNameOrDefault,
  isCompleteInvitationCode,
  normalizeInvitationCode,
} from '../household';

describe('normalizeInvitationCode', () => {
  it('macht Großbuchstaben und entfernt Leer- und Sonderzeichen', () => {
    expect(normalizeInvitationCode(' k7p-2qx ')).toBe('K7P2QX');
    expect(normalizeInvitationCode('a1 b2 c3')).toBe('A1B2C3');
  });

  it('kürzt auf 6 Zeichen', () => {
    expect(normalizeInvitationCode('ABCDEF123')).toBe('ABCDEF');
  });

  it('lässt Umlaute und andere Zeichen weg', () => {
    expect(normalizeInvitationCode('ÄB€C')).toBe('BC');
  });
});

describe('isCompleteInvitationCode', () => {
  it('akzeptiert genau 6 aufbereitete Zeichen', () => {
    expect(isCompleteInvitationCode('K7P2QX')).toBe(true);
  });

  it('lehnt zu kurze oder nicht aufbereitete Codes ab', () => {
    expect(isCompleteInvitationCode('K7P2Q')).toBe(false);
    expect(isCompleteInvitationCode('k7p2qx')).toBe(false);
    expect(isCompleteInvitationCode('')).toBe(false);
  });
});

describe('householdNameOrDefault', () => {
  it('nimmt den Vorschlag, wenn nichts eingegeben ist', () => {
    expect(householdNameOrDefault('   ', 'Unser Haushalt')).toBe('Unser Haushalt');
  });

  it('trimmt und fasst Leerzeichen zusammen', () => {
    expect(householdNameOrDefault('  Haus   am  See ', 'x')).toBe('Haus am See');
  });

  it('begrenzt die Länge', () => {
    const name = householdNameOrDefault('a'.repeat(100), 'x');
    expect(name).toHaveLength(HOUSEHOLD_NAME_MAX_LENGTH);
  });
});
