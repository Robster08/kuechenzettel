import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { markSeedPending, seedIfPending } from '@/db/seed';

import { useAuth } from './auth';
import { de } from './de';
import { supabase } from './supabase';

export type Household = { id: string; name: string };

/**
 * loading: wird gerade ermittelt (Startbildschirm bleibt stehen)
 * ready:   bekannt – `household` ist der Haushalt oder null (noch keiner → Onboarding)
 * error:   unbekannt, weil der Server nicht erreichbar war und nichts zwischengespeichert ist
 */
export type HouseholdStatus = 'loading' | 'ready' | 'error';

type HouseholdState = {
  household: Household | null;
  status: HouseholdStatus;
  reload: () => Promise<void>;
  createHousehold: (name: string) => Promise<void>;
  joinHousehold: (code: string) => Promise<void>;
};

const HouseholdContext = createContext<HouseholdState | null>(null);

function client() {
  if (!supabase) throw new Error(de.config.missingSupabase);
  return supabase;
}

// Zwischenspeicher je Nutzer, damit die App auch ohne Netz weiß, zu welchem Haushalt sie gehört
// (Offline zuerst). Bis die lokale Datenbank kommt, reicht dafür localStorage (expo-sqlite).
const cacheKey = (userId: string) => `kuechenzettel.household.${userId}`;

function readCache(userId: string): Household | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    return raw ? (JSON.parse(raw) as Household) : null;
  } catch {
    return null;
  }
}

function writeCache(userId: string, household: Household | null) {
  if (household) localStorage.setItem(cacheKey(userId), JSON.stringify(household));
  else localStorage.removeItem(cacheKey(userId));
}

/** Fragt beim Server den Haushalt des angemeldeten Nutzers ab (RLS liefert nur den eigenen Eintrag). */
async function fetchHousehold(userId: string): Promise<Household | null> {
  const { data, error } = await client()
    .from('household_member')
    .select('household(id, name)')
    .eq('user_id', userId)
    .maybeSingle<{ household: Household | null }>();
  if (error) throw error;
  return data?.household ?? null;
}

/**
 * Haushalt vom Server holen und zwischenspeichern. Ohne Verbindung gilt der Zwischenspeicher;
 * gibt es keinen, ist der Stand unbekannt ('error').
 */
async function resolveHousehold(userId: string): Promise<[Household | null, HouseholdStatus]> {
  try {
    const fresh = await fetchHousehold(userId);
    writeCache(userId, fresh);
    return [fresh, 'ready'];
  } catch {
    const cached = readCache(userId);
    return [cached, cached ? 'ready' : 'error'];
  }
}

/** Erzeugt einen Einladungscode für den eigenen Haushalt (6 Zeichen, 48 h gültig, einmal einlösbar). */
export async function createInvitation(): Promise<string> {
  const { data, error } = await client().rpc('create_invitation');
  if (error) throw error;
  return data as string;
}

type DbError = { code?: string; message?: string };

function isNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const message = (error as DbError | null)?.message ?? '';
  return /network request failed|failed to fetch/i.test(message);
}

/** Übersetzt Fehler aus den Haushalts-Funktionen der Datenbank in einen deutschen Text. */
export function householdErrorMessage(error: unknown): string {
  if (isNetworkError(error)) return de.household.errors.network;
  // P0002: so meldet redeem_invitation() einen ungültigen, benutzten oder abgelaufenen Code.
  if ((error as DbError | null)?.code === 'P0002') return de.household.errors.invalidInvitation;
  return de.household.errors.generic;
}

/** 23505: Der Nutzer gehört schon zu einem Haushalt (z. B. auf dem anderen Gerät gerade beigetreten). */
function isAlreadyMember(error: unknown): boolean {
  return (error as DbError | null)?.code === '23505';
}

/**
 * Stellt den Haushalt des angemeldeten Nutzers bereit. Ohne Haushalt zeigt das Wurzel-Layout
 * das Onboarding. Zuerst gilt der zwischengespeicherte Stand, danach der vom Server.
 */
export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // Der Stand vom Server merkt sich, für welchen Nutzer er gilt. Solange er für den aktuellen Nutzer
  // fehlt, gilt der Zwischenspeicher – oder 'loading', damit nicht kurz das Onboarding aufblitzt.
  const [state, setState] = useState<{
    userId: string;
    household: Household | null;
    status: HouseholdStatus;
  } | null>(null);
  const cached = useMemo(() => (userId ? readCache(userId) : null), [userId]);
  const isFresh = state !== null && state.userId === userId;
  const household = isFresh ? state.household : cached;
  const status: HouseholdStatus = isFresh ? state.status : cached ? 'ready' : 'loading';

  const setFor = useCallback(
    (uid: string, next: Household | null, nextStatus: HouseholdStatus) =>
      setState({ userId: uid, household: next, status: nextStatus }),
    [],
  );

  useEffect(() => {
    if (!userId) return;
    let active = true;
    resolveHousehold(userId).then(([next, nextStatus]) => {
      if (active) setFor(userId, next, nextStatus);
    });
    return () => {
      active = false;
    };
  }, [userId, setFor]);

  // Ausstehende Startdaten einspielen, sobald der Haushalt feststeht (auch nach einem Absturz).
  const householdId = household?.id ?? null;
  useEffect(() => {
    if (!householdId) return;
    try {
      seedIfPending(householdId);
    } catch (error) {
      console.warn('Startdaten konnten nicht eingespielt werden', error);
    }
  }, [householdId]);

  async function reload() {
    if (!userId) return;
    setFor(userId, null, 'loading');
    const [next, nextStatus] = await resolveHousehold(userId);
    setFor(userId, next, nextStatus);
  }

  async function afterMembershipChange(action: () => Promise<unknown>) {
    if (!userId) return;
    try {
      await action();
    } catch (error) {
      if (!isAlreadyMember(error)) throw error;
    }
    const fresh = await fetchHousehold(userId);
    writeCache(userId, fresh);
    setFor(userId, fresh, 'ready');
  }

  async function createHousehold(name: string) {
    await afterMembershipChange(async () => {
      const { data, error } = await client().rpc('create_household', { household_name: name });
      if (error) throw error;
      // Nur wer den Haushalt anlegt, spielt Startdaten ein. Wer beitritt, bekommt sie per Sync –
      // sonst würden die Startdaten Änderungen der anderen Person überschreiben.
      markSeedPending(data as string);
    });
  }

  async function joinHousehold(code: string) {
    await afterMembershipChange(async () => {
      const { error } = await client().rpc('redeem_invitation', { invitation_code: code });
      if (error) throw error;
    });
  }

  return (
    <HouseholdContext value={{ household, status, reload, createHousehold, joinHousehold }}>
      {children}
    </HouseholdContext>
  );
}

export function useHousehold(): HouseholdState {
  const state = use(HouseholdContext);
  if (!state)
    throw new Error('useHousehold muss innerhalb von <HouseholdProvider> verwendet werden.');
  return state;
}
