import NetInfo from '@react-native-community/netinfo';
import { addDatabaseChangeListener } from 'expo-sqlite';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { useOutboxCounts } from '@/db/catalog';
import { useAuth } from '@/lib/auth';
import { useHousehold } from '@/lib/household';
import { supabase } from '@/lib/supabase';

import { PULL_ORDER, enqueueSync } from './engine';
import { backoffDelay, isOnline, syncIndicator, type SyncIndicator } from './status';

/** Wartezeit nach einer lokalen Änderung, bevor gesendet wird – fasst schnelle Folgen zusammen. */
const PUSH_DEBOUNCE_MS = 500;
/** Wartezeit nach einem Realtime-Hinweis – mehrere Zeilen einer Änderung lösen einen Pull aus. */
const PULL_DEBOUNCE_MS = 300;
/** Takt, in dem eine nicht leere Outbox erneut gesendet wird. */
const PUSH_INTERVAL_MS = 60 * 1000;

type Mode = 'push' | 'full';

type SyncState = {
  /** Sendet und holt sofort ab (z. B. Wischen nach unten). Wirft bei Fehlern. */
  syncNow: () => Promise<void>;
  /** Was die Anzeige im Kopf zeigt (offline, Fehler, ausstehend, alles gut). */
  indicator: SyncIndicator;
};

const SyncContext = createContext<SyncState | null>(null);

/**
 * Hält den Abgleich am Laufen, solange jemand angemeldet ist und einen Haushalt hat.
 * Senden + Abholen: beim Start, im Vordergrund, wenn das Netz zurückkommt und auf
 * Realtime-Hinweise vom Server. Nur senden: nach lokalen Änderungen und alle 60 s.
 * Schlägt ein Abgleich fehl, folgt ein neuer Versuch mit wachsendem Abstand (Backoff).
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { household } = useHousehold();
  const householdId = session && household ? household.id : null;

  const [online, setOnline] = useState(true);
  const [failures, setFailures] = useState(0);
  const { pending } = useOutboxCounts(householdId ?? '');
  const runRef = useRef<(mode: Mode) => Promise<void>>(async () => {});

  useEffect(() => {
    if (!householdId) return;
    let disposed = false;
    let failureCount = 0;
    let isNetOnline = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pushTimer: ReturnType<typeof setTimeout> | undefined;
    let pullTimer: ReturnType<typeof setTimeout> | undefined;

    const run = async (mode: Mode) => {
      clearTimeout(retryTimer);
      try {
        await enqueueSync(householdId, mode);
        if (disposed) return;
        failureCount = 0;
        setFailures(0);
      } catch (e) {
        if (disposed) throw e;
        failureCount += 1;
        setFailures(failureCount);
        console.warn(`Sync fehlgeschlagen (${failureCount}. Mal)`, e);
        retryTimer = setTimeout(() => runIfOnline('full'), backoffDelay(failureCount));
        throw e;
      }
    };
    // Automatische Läufe nur mit Netz; Fehler sind oben schon behandelt.
    const runIfOnline = (mode: Mode) => {
      if (isNetOnline) run(mode).catch(() => undefined);
    };
    runRef.current = run;

    runIfOnline('full');

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') runIfOnline('full');
    });

    const net = NetInfo.addEventListener((state) => {
      const now = isOnline(state);
      const cameBack = now && !isNetOnline;
      isNetOnline = now;
      setOnline(now);
      if (cameBack) {
        failureCount = 0;
        runIfOnline('full');
      }
    });

    const changes = addDatabaseChangeListener((event) => {
      if (event.tableName !== 'outbox') return;
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => runIfOnline('push'), PUSH_DEBOUNCE_MS);
    });

    // Leere Outbox kostet nur eine lokale Abfrage. Während eines Backoffs wartet der Takt.
    const interval = setInterval(() => {
      if (failureCount === 0) runIfOnline('push');
    }, PUSH_INTERVAL_MS);

    // Realtime: Ereignisse sind nur ein Hinweis „es gibt Neues“ – abgeholt wird per Pull.
    const schedulePull = () => {
      clearTimeout(pullTimer);
      pullTimer = setTimeout(() => runIfOnline('full'), PULL_DEBOUNCE_MS);
    };
    const channel = supabase?.channel(`sync:${householdId}`);
    if (channel) {
      for (const table of PULL_ORDER) {
        channel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` },
          schedulePull,
        );
      }
      // Nach (Wieder-)Verbindung nachholen, was in der Zwischenzeit passiert ist.
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') schedulePull();
      });
    }

    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      clearTimeout(pushTimer);
      clearTimeout(pullTimer);
      clearInterval(interval);
      appState.remove();
      net();
      changes.remove();
      if (channel) supabase?.removeChannel(channel);
      runRef.current = async () => {};
    };
  }, [householdId]);

  const syncNow = useCallback(() => runRef.current('full'), []);
  const indicator = syncIndicator({ online, failures, pending });

  return <SyncContext value={{ syncNow, indicator }}>{children}</SyncContext>;
}

export function useSync(): SyncState {
  const state = use(SyncContext);
  if (!state) throw new Error('useSync außerhalb von SyncProvider');
  return state;
}
