import 'expo-sqlite/localStorage/install';
import './cryptoPolyfill';

import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { isAnonymousDataRequest, parseStoredSession, sessionStorageKey } from './authSession';

/** Projekt-URL und anon-Key (öffentliche Werte, aus .env.local bzw. EAS-Umgebungsvariablen). */
export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** true, wenn URL und anon-Key gesetzt sind. Ohne sie startet die App trotzdem (nur lokal). */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/**
 * Datenanfragen gehen nur mit gültiger Anmeldung raus. Mit dem anon-Key kämen wegen RLS leere
 * Antworten zurück – die App hielte das für „kein Haushalt“. So gilt es als Netzfehler, und der
 * nächste Versuch klappt, sobald das Token erneuert ist.
 */
const fetchSignedIn: typeof fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  const authorization = new Headers(init?.headers).get('Authorization');
  if (isAnonymousDataRequest(url, authorization, supabaseAnonKey)) {
    return Promise.reject(new TypeError('Network request failed: Anmeldung nicht erneuert'));
  }
  return fetch(input, init);
};

/**
 * Supabase-Client der App. Die Sitzung wird über den localStorage-Ersatz von expo-sqlite
 * dauerhaft gespeichert. Der anon-Key ist öffentlich gedacht; geschützt wird über RLS.
 * PKCE: Magic Link und Google liefern nur einen Einmal-Code in der Rücksprung-Adresse,
 * keine Tokens – der Code ist ohne den lokal gespeicherten Schlüssel wertlos.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: localStorage,
        storageKey: sessionStorageKey(supabaseUrl),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
      global: { fetch: fetchSignedIn },
    })
  : null;

/**
 * Sitzung direkt aus dem Speicher, auch mit abgelaufenem Token. `auth.getSession()` liefert ohne
 * Netz dann null, obwohl niemand abgemeldet ist. Ist die Anmeldung wirklich ungültig, löscht
 * supabase-js sie selbst aus dem Speicher und meldet SIGNED_OUT.
 */
export function storedSession(): Session | null {
  if (!isSupabaseConfigured) return null;
  return parseStoredSession(localStorage.getItem(sessionStorageKey(supabaseUrl)));
}

// Token nur erneuern, solange die App im Vordergrund ist (Empfehlung von Supabase für React Native).
if (supabase) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
