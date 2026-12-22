import { describe, expect, it } from '@jest/globals';

import { isAnonymousDataRequest, parseStoredSession, sessionStorageKey } from '../authSession';

describe('sessionStorageKey', () => {
  it('entspricht dem Standard von supabase-js', () => {
    expect(sessionStorageKey('https://abc.supabase.co')).toBe('sb-abc-auth-token');
    expect(sessionStorageKey('http://127.0.0.1:54321')).toBe('sb-127-auth-token');
  });
});

describe('parseStoredSession', () => {
  const session = { access_token: 'a', refresh_token: 'r', expires_at: 1, user: { id: 'u' } };

  it('liest auch eine abgelaufene Sitzung', () => {
    expect(parseStoredSession(JSON.stringify(session))).toEqual(session);
  });

  it('verwirft Fehlendes und Unvollständiges', () => {
    expect(parseStoredSession(null)).toBeNull();
    expect(parseStoredSession('kein json')).toBeNull();
    expect(parseStoredSession('null')).toBeNull();
    expect(parseStoredSession(JSON.stringify({ ...session, refresh_token: '' }))).toBeNull();
    expect(parseStoredSession(JSON.stringify({ ...session, user: {} }))).toBeNull();
  });
});

describe('isAnonymousDataRequest', () => {
  const rest = 'https://abc.supabase.co/rest/v1/item?select=*';

  it('erkennt Datenanfragen ohne Anmeldung', () => {
    expect(isAnonymousDataRequest(rest, 'Bearer anon', 'anon')).toBe(true);
    expect(isAnonymousDataRequest(rest, null, 'anon')).toBe(true);
    expect(
      isAnonymousDataRequest('https://abc.supabase.co/functions/v1/recipe-import', null, 'anon'),
    ).toBe(true);
  });

  it('lässt angemeldete Anfragen und die Anmeldung selbst durch', () => {
    expect(isAnonymousDataRequest(rest, 'Bearer token', 'anon')).toBe(false);
    expect(
      isAnonymousDataRequest('https://abc.supabase.co/auth/v1/token', 'Bearer anon', 'anon'),
    ).toBe(false);
  });
});
