import 'expo-sqlite/localStorage/install';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** true, wenn URL und anon-Key gesetzt sind. Ohne sie startet die App trotzdem (nur lokal). */
export const isSupabaseConfigured = Boolean(url && anonKey);

/**
 * Supabase-Client der App. Die Sitzung wird über den localStorage-Ersatz von expo-sqlite
 * dauerhaft gespeichert. Der anon-Key ist öffentlich gedacht; geschützt wird über RLS.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: {
        storage: localStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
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
