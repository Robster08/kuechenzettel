import 'expo-sqlite/localStorage/install';
import './cryptoPolyfill';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

/** Projekt-URL und anon-Key (öffentliche Werte, aus .env.local bzw. EAS-Umgebungsvariablen). */
export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** true, wenn URL und anon-Key gesetzt sind. Ohne sie startet die App trotzdem (nur lokal). */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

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
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;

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
