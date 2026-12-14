import { describe, expect, it } from '@jest/globals';

import { BACKOFF_MAX_MS, backoffDelay, isOnline, syncIndicator } from '../status';

describe('backoffDelay', () => {
  it('verdoppelt ab 2 s und deckelt bei 5 min', () => {
    expect([0, 1, 2, 3, 4].map(backoffDelay)).toEqual([0, 2000, 4000, 8000, 16000]);
    expect(backoffDelay(9)).toBe(BACKOFF_MAX_MS);
    expect(backoffDelay(50)).toBe(BACKOFF_MAX_MS);
  });
});

describe('isOnline', () => {
  it('ist nur bei ausdrücklich fehlender Verbindung offline', () => {
    expect(isOnline({ isConnected: true, isInternetReachable: true })).toBe(true);
    expect(isOnline({ isConnected: true, isInternetReachable: null })).toBe(true);
    expect(isOnline({ isConnected: null, isInternetReachable: undefined })).toBe(true);
    expect(isOnline({ isConnected: false, isInternetReachable: null })).toBe(false);
    expect(isOnline({ isConnected: true, isInternetReachable: false })).toBe(false);
  });
});

describe('syncIndicator', () => {
  it('zeigt offline vor Fehler vor ausstehend', () => {
    expect(syncIndicator({ online: false, failures: 3, pending: 5 })).toBe('offline');
    expect(syncIndicator({ online: true, failures: 1, pending: 5 })).toBe('error');
    expect(syncIndicator({ online: true, failures: 0, pending: 2 })).toBe('pending');
    expect(syncIndicator({ online: true, failures: 0, pending: 0 })).toBe('ok');
  });
});
