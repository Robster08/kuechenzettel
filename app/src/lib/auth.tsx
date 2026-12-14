import { isAuthError, type Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';

import { normalizeEmail, parseAuthCallback } from './authUrl';
import { de } from './de';
import { supabase, supabaseAnonKey, supabaseUrl } from './supabase';

/**
 * Rücksprung-Adresse für Magic Link und Google: `kuechenzettel://auth/callback`.
 * Expo Router öffnet dafür den Screen src/app/auth/callback.tsx.
 * In Supabase unter „Redirect URLs“ freigegeben (lokal: additional_redirect_urls in config.jsonc).
 */
export const authRedirectUrl = Linking.createURL('auth/callback');

function client() {
  if (!supabase) throw new Error(de.config.missingSupabase);
  return supabase;
}

/**
 * Schickt eine E-Mail mit 6-stelligem Code und Magic Link. Legt beim ersten Mal das Konto an.
 * Der Code funktioniert immer; der Link nur, wenn er auf dem Handy geöffnet wird.
 */
export async function sendEmailCode(email: string): Promise<void> {
  const { error } = await client().auth.signInWithOtp({
    email: normalizeEmail(email),
    options: { emailRedirectTo: authRedirectUrl, shouldCreateUser: true },
  });
  if (error) throw error;
}

/** Meldet mit dem Code aus der E-Mail an. Die Sitzung kommt über onAuthStateChange. */
export async function verifyEmailCode(email: string, code: string): Promise<void> {
  const { error } = await client().auth.verifyOtp({
    email: normalizeEmail(email),
    token: code,
    type: 'email',
  });
  if (error) throw error;
}

// Unter Android kommt die Rücksprung-Adresse von Google zweimal an: als Ergebnis von
// openAuthSessionAsync und als Deep Link für Expo Router. Ein Code darf nur einmal getauscht werden.
const exchangedCodes = new Set<string>();

/** Tauscht den Einmal-Code aus Magic Link oder Google gegen eine Sitzung (PKCE). */
export async function exchangeAuthCode(code: string): Promise<void> {
  if (exchangedCodes.has(code)) return;
  exchangedCodes.add(code);
  const { error } = await client().auth.exchangeCodeForSession(code);
  if (error) {
    exchangedCodes.delete(code);
    throw error;
  }
}

/**
 * Google-Anmeldung im System-Browser (Custom Tab). Supabase leitet danach mit einem Code
 * auf `kuechenzettel://auth/callback` zurück. Abbruch durch den Nutzer ist kein Fehler.
 */
export async function signInWithGoogle(): Promise<void> {
  const { data, error } = await client().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: authRedirectUrl, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, authRedirectUrl);
  if (result.type !== 'success') return;

  const callback = parseAuthCallback(result.url);
  if (callback.error) throw new Error(callback.error);
  if (callback.code) await exchangeAuthCode(callback.code);
}

/** Fragt bei Supabase nach, ob Google als Anbieter eingeschaltet ist. Ohne Verbindung: false. */
export async function isGoogleEnabled(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey },
    });
    if (!response.ok) return false;
    const settings = (await response.json()) as { external?: Record<string, boolean> };
    return settings.external?.google === true;
  } catch {
    return false;
  }
}

/** Übersetzt Fehler von Supabase in einen deutschen Text für die Oberfläche. */
export function authErrorMessage(error: unknown): string {
  if (isAuthError(error)) {
    if (error.name === 'AuthRetryableFetchError') return de.auth.errors.network;
    if (error.status === 429 || error.code?.startsWith('over_')) return de.auth.errors.rateLimit;
    if (error.code === 'otp_expired' || error.code === 'invalid_credentials') {
      return de.auth.errors.invalidCode;
    }
    if (error.code === 'flow_state_not_found' || error.code === 'flow_state_expired') {
      return de.auth.errors.linkExpired;
    }
  }
  if (error instanceof TypeError) return de.auth.errors.network;
  return de.auth.errors.generic;
}

type AuthState = {
  session: Session | null;
  /** true, bis die gespeicherte Sitzung gelesen ist (so lange bleibt der Startbildschirm). */
  isLoading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/**
 * Stellt die Sitzung bereit. Supabase speichert sie dauerhaft und erneuert das Token selbst;
 * ohne Netz bleibt die gespeicherte Sitzung erhalten, die App arbeitet lokal weiter.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(supabase));

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSession(data.session);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setIsLoading(false);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    // scope 'local': nur dieses Gerät abmelden, klappt auch ohne Netz.
    await client().auth.signOut({ scope: 'local' });
  }

  return <AuthContext value={{ session, isLoading, signOut }}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  const state = use(AuthContext);
  if (!state) throw new Error('useAuth muss innerhalb von <AuthProvider> verwendet werden.');
  return state;
}
