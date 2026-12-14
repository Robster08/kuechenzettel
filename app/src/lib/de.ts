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
    recipes: 'Hier entstehen eure Rezepte (Meilenstein M3).',
  },
  shopping: {
    inputPlaceholder: 'Artikel hinzufügen …',
    addNew: (name: string) => `„${name}“ als neuen Artikel hinzufügen`,
    empty: 'Die Liste ist leer.\nTippe oben ein, was ihr braucht.',
    other: 'Sonstiges',
    createdItem: (name: string, other: string) => `„${name}“ neu angelegt (unter ${other}).`,
    alreadyOpen: (name: string) => `„${name}“ steht schon auf der Liste.`,
    noteAdded: (name: string) => `„${name}“ steht schon drauf – Spezifikation ergänzt.`,
    checkedOff: (name: string) => `„${name}“ abgehakt.`,
    undo: 'Rückgängig',
    checkOffHint: 'Antippen zum Abhaken',
    recentlyBought: (count: number) => `Zuletzt gekauft (${count})`,
    recentHint: 'Antippen, um es wieder auf die Liste zu setzen',
    reopened: (name: string) => `„${name}“ steht wieder auf der Liste.`,
    frequentLabel: 'Häufig gekauft',
    shoppingModeOn: 'Einkaufsmodus einschalten',
    shoppingModeOff: 'Einkaufsmodus beenden',
    shoppingModeActive: 'Einkaufsmodus – Display bleibt an',
    showInput: 'Artikel hinzufügen',
    fromPantry: 'aus dem Vorrat',
    fromRecipe: 'aus einem Rezept',
    addedByMe: 'von dir hinzugefügt',
    addedByOther: 'von der anderen Person hinzugefügt',
    added: (name: string) => `„${name}“ steht auf der Liste.`,
    quantityAction: 'Menge',
    editHint: 'Lange drücken, um die Menge zu ändern',
    addWithQuantityHint: 'Lange drücken, um vorher die Menge zu wählen',
    syncFailed: 'Abgleich fehlgeschlagen – die Liste bleibt auf diesem Gerät gespeichert.',
  },
  quantity: {
    title: (name: string) => `Menge für ${name}`,
    unitLabel: 'Einheit',
    amountLabel: 'Menge',
    customAmount: 'Andere Menge',
    restLabel: 'Notiz (optional)',
    save: 'Übernehmen',
    clear: 'Ohne Menge',
    cancel: 'Abbrechen',
    invalidAmount: 'Bitte eine Zahl größer als 0 eingeben.',
  },
  sync: {
    /** Kurztexte der Anzeige im Kopf (siehe src/ui/SyncIndicator.tsx). */
    indicator: {
      offline: 'offline',
      error: 'Abgleich hakt',
      pending: 'wird übertragen',
    },
  },
  pantryStatus: {
    available: 'da',
    low: 'knapp',
    empty: 'leer',
  },
  pantry: {
    inputPlaceholder: 'Zum Vorrat hinzufügen …',
    addNew: (name: string) => `„${name}“ als neuen Artikel anlegen`,
    empty:
      'Der Vorrat ist leer.\nAbgehakte Einkäufe landen hier von selbst – oder tippe oben ein, was da ist.',
    noLocation: 'Ohne Lagerort',
    added: (name: string) => `„${name}“ ist jetzt im Vorrat.`,
    restocked: (name: string) => `„${name}“ ist wieder da.`,
    alreadyAvailable: (name: string) => `„${name}“ ist schon da.`,
    createdItem: (name: string) => `„${name}“ neu angelegt (ohne Lagerort).`,
    bestBefore: (date: string) => `MHD ${date}`,
    statusHint: 'Antippen schaltet weiter: da, knapp, leer',
    statusLabel: (status: string) => `Status: ${status}`,
    putOnList: (name: string) => `„${name}“ steht jetzt auf der Einkaufsliste.`,
    takenOffList: (name: string) => `„${name}“ ist wieder da – von der Liste genommen.`,
    onList: 'Steht auf der Einkaufsliste',
    swipeEmpty: 'leer',
    swipeHint: 'Nach links wischen setzt auf leer',
    undo: 'Rückgängig',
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
  household: {
    welcomeTitle: 'Willkommen!',
    welcomeText:
      'Legt einen gemeinsamen Haushalt an – oder tretet mit einem Einladungscode einem bestehenden bei.',
    createTitle: 'Neuen Haushalt anlegen',
    nameLabel: 'Name des Haushalts',
    defaultName: 'Unser Haushalt',
    create: 'Haushalt anlegen',
    or: 'oder',
    joinTitle: 'Einem Haushalt beitreten',
    codeLabel: 'Einladungscode',
    codeHint: 'Den Code erzeugt die andere Person unter Einstellungen → „Person einladen“.',
    join: 'Beitreten',
    loadFailed: 'Haushalt konnte nicht geladen werden.',
    retry: 'Erneut versuchen',
    errors: {
      invalidInvitation: 'Der Code ist ungültig, schon benutzt oder abgelaufen.',
      network: 'Keine Verbindung zum Server. Bitte Internetverbindung prüfen.',
      generic: 'Das hat nicht geklappt. Bitte erneut versuchen.',
    },
  },
  settings: {
    title: 'Einstellungen',
    open: 'Einstellungen',
    householdSection: 'Haushalt',
    invite: 'Person einladen',
    inviteText:
      'Die andere Person meldet sich in der App an und gibt diesen Code ein. Er gilt 48 Stunden und nur einmal.',
    share: 'Code teilen',
    shareMessage: (code: string) =>
      `Komm in unseren Haushalt bei Küchenzettel: Melde dich in der App an und gib den Code ${code} ein (48 Stunden gültig).`,
    catalog: (items: number, categories: number, locations: number) =>
      `${items} Artikel · ${categories} Kategorien · ${locations} Lagerorte`,
    catalogEmpty: 'Noch keine Artikel auf diesem Gerät.',
    syncTitle: 'Abgleich',
    syncDone: 'Alle Änderungen sind übertragen.',
    syncPending: (count: number) =>
      count === 1
        ? '1 Änderung wartet auf Übertragung.'
        : `${count} Änderungen warten auf Übertragung.`,
    syncRejected: (count: number) =>
      count === 1
        ? '1 Änderung wurde vom Server abgelehnt.'
        : `${count} Änderungen wurden vom Server abgelehnt.`,
    categories: 'Kategorien',
    categoriesHint: 'Reihenfolge wie euer Weg durch den Laden',
    showAddedBy: 'Wer hat’s hinzugefügt',
    showAddedByHint: 'Farbpunkt je Person an den Listeneinträgen',
    accountSection: 'Konto',
    signedInAs: (email: string) => `Angemeldet als ${email}`,
  },
  categories: {
    title: 'Kategorien',
    intro:
      'Die Liste zeigt die Kategorien in dieser Reihenfolge – am besten wie euer Weg durch den Laden.',
    moveUp: (name: string) => `${name} nach oben`,
    moveDown: (name: string) => `${name} nach unten`,
    empty: 'Noch keine Kategorien auf diesem Gerät.',
  },
  database: {
    migrationFailed: 'Die lokale Datenbank konnte nicht vorbereitet werden.',
  },
  config: {
    missingSupabase:
      'Supabase ist nicht konfiguriert. Bitte .env.local anlegen (siehe .env.example).',
  },
} as const;
