/**
 * Alle Texte der Oberfläche an einer Stelle (App-Sprache: nur Deutsch).
 * Bezeichner im Code sind englisch, die Werte deutsch.
 */
export const de = {
  appName: 'Küchenzettel',
  tabs: {
    shoppingList: 'Liste',
    pantry: 'Vorrat',
    recipes: 'Rezepte',
  },
  placeholder: {
    shoppingList: 'Hier entsteht die gemeinsame Einkaufsliste (Meilenstein M1).',
    pantry: 'Hier entsteht die Vorratsübersicht (Meilenstein M2).',
    recipes: 'Hier entstehen eure Rezepte (Meilenstein M3).',
  },
  pantryStatus: {
    available: 'da',
    low: 'knapp',
    empty: 'leer',
  },
  auth: {
    subtitle: 'Eure gemeinsame Einkaufsliste',
    google: 'Mit Google anmelden',
    googleNotConfigured: 'Google-Anmeldung ist noch nicht eingerichtet.',
    or: 'oder per E-Mail',
    emailLabel: 'E-Mail-Adresse',
    sendCode: 'Anmeldecode senden',
    codeSent: (email: string) =>
      `Wir haben eine E-Mail an ${email} geschickt. Gib den Code ein oder tippe in der E-Mail auf den Link.`,
    codeLabel: 'Anmeldecode',
    verifyCode: 'Anmelden',
    resendCode: 'Neuen Code senden',
    codeResent: 'Neuer Code ist unterwegs.',
    changeEmail: 'Andere E-Mail-Adresse',
    signingIn: 'Anmeldung läuft …',
    backToSignIn: 'Zurück zur Anmeldung',
    signOut: 'Abmelden',
    signOutConfirmTitle: 'Abmelden?',
    signOutConfirmText: 'Du kannst dich jederzeit wieder anmelden.',
    cancel: 'Abbrechen',
    errors: {
      invalidEmail: 'Bitte eine gültige E-Mail-Adresse eingeben.',
      invalidCode: 'Der Code ist falsch oder abgelaufen.',
      linkExpired: 'Der Link ist ungültig oder abgelaufen. Bitte neu anmelden.',
      rateLimit: 'Zu viele Versuche. Bitte warte einen Moment und versuche es dann erneut.',
      network: 'Keine Verbindung zum Server. Bitte Internetverbindung prüfen.',
      generic: 'Anmeldung fehlgeschlagen. Bitte erneut versuchen.',
    },
  },
  config: {
    missingSupabase:
      'Supabase ist nicht konfiguriert. Bitte .env.local anlegen (siehe .env.example).',
  },
} as const;
