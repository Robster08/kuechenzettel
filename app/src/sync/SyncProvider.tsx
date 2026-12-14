import { addDatabaseChangeListener } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/lib/auth';
import { useHousehold } from '@/lib/household';

import { enqueueSync } from './engine';

/** Wartezeit nach einer lokalen Änderung, bevor gesendet wird – fasst schnelle Folgen zusammen. */
const PUSH_DEBOUNCE_MS = 500;

type SyncState = {
  /** Sendet und holt sofort ab (z. B. Wischen nach unten). Wirft bei Fehlern. */
  syncNow: () => Promise<void>;
};

const SyncContext = createContext<SyncState | null>(null);

/**
 * Startet den Abgleich, solange jemand angemeldet ist und einen Haushalt hat:
 * - beim Start und wenn die App in den Vordergrund kommt: senden + abholen
 * - nach jeder lokalen Änderung (neue Outbox-Einträge): senden, entprellt
 * Realtime, Netzwechsel und Wiederholung mit Backoff kommen in M1, Schritt 4.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { household } = useHousehold();
  const householdId = session && household ? household.id : null;

  useEffect(() => {
    if (!householdId) return;
    const run = (mode: 'push' | 'full') =>
      enqueueSync(householdId, mode).catch((e: unknown) => console.warn('Sync fehlgeschlagen', e));

    run('full');

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') run('full');
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const changes = addDatabaseChangeListener((event) => {
      if (event.tableName !== 'outbox') return;
      clearTimeout(timer);
      timer = setTimeout(() => run('push'), PUSH_DEBOUNCE_MS);
    });

    return () => {
      appState.remove();
      changes.remove();
      clearTimeout(timer);
    };
  }, [householdId]);

  const syncNow = useCallback(async () => {
    if (householdId) await enqueueSync(householdId, 'full');
  }, [householdId]);

  return <SyncContext value={{ syncNow }}>{children}</SyncContext>;
}

export function useSync(): SyncState {
  const state = use(SyncContext);
  if (!state) throw new Error('useSync außerhalb von SyncProvider');
  return state;
}
