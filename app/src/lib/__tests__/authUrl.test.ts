import { describe, expect, it } from '@jest/globals';

import {
  isPlausibleEmail,
  normalizeEmail,
  normalizeOtpCode,
  OTP_LENGTH,
  parseAuthCallback,
} from '../authUrl';

describe('parseAuthCallback', () => {
  it('liest den Code aus der Query', () => {
    expect(parseAuthCallback('kuechenzettel://auth/callback?code=abc-123')).toEqual({
      code: 'abc-123',
      error: null,
    });
  });

  it('liefert null ohne Parameter', () => {
    expect(parseAuthCallback('kuechenzettel://auth/callback')).toEqual({
      code: null,
      error: null,
    });
  });

  it('bevorzugt die Fehlerbeschreibung und dekodiert sie', () => {
    const url =
      'kuechenzettel://auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
    expect(parseAuthCallback(url)).toEqual({
      code: null,
      error: 'Email link is invalid or has expired',
    });
  });

  it('liest Fehler auch aus dem Fragment', () => {
    expect(parseAuthCallback('kuechenzettel://auth/callback#error=server_error')).toEqual({
      code: null,
      error: 'server_error',
    });
  });

  it('nimmt den Code aus der Query, auch wenn ein Fragment folgt', () => {
    expect(parseAuthCallback('kuechenzettel://auth/callback?code=xyz#')).toEqual({
      code: 'xyz',
      error: null,
    });
  });

  it('übersteht kaputte Prozent-Kodierung', () => {
    expect(parseAuthCallback('kuechenzettel://auth/callback?error=%E0%A4%A')).toEqual({
      code: null,
      error: '%E0%A4%A',
    });
  });
});

describe('normalizeEmail und isPlausibleEmail', () => {
  it('entfernt Leerzeichen und schreibt klein', () => {
    expect(normalizeEmail('  Person1@Test.Local ')).toBe('person1@test.local');
  });

  it('akzeptiert normale Adressen', () => {
    expect(isPlausibleEmail('a@test.local')).toBe(true);
    expect(isPlausibleEmail(' a@test.local ')).toBe(true);
  });

  it('lehnt offensichtlich falsche Eingaben ab', () => {
    expect(isPlausibleEmail('')).toBe(false);
    expect(isPlausibleEmail('a@test')).toBe(false);
    expect(isPlausibleEmail('a test@test.local')).toBe(false);
    expect(isPlausibleEmail('test.local')).toBe(false);
  });
});

describe('normalizeOtpCode', () => {
  it('behält nur Ziffern', () => {
    expect(normalizeOtpCode('123 456')).toBe('123456');
    expect(normalizeOtpCode('12-34ab')).toBe('1234');
  });

  it('kürzt auf die Code-Länge', () => {
    expect(normalizeOtpCode('12345678')).toHaveLength(OTP_LENGTH);
  });
});
