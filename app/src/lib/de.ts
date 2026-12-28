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
    plan: 'Plan',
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
    openCount: (n: number) => (n === 1 ? '1 Artikel offen' : `${n} Artikel offen`),
    recentlyBought: (count: number) => `Zuletzt gekauft (${count})`,
    recentHint: 'Antippen, um es wieder auf die Liste zu setzen',
    reopened: (name: string) => `„${name}“ steht wieder auf der Liste.`,
    frequentLabel: 'Häufig gekauft',
    shoppingModeOn: 'Einkaufsmodus einschalten',
    shoppingModeOff: 'Einkaufsmodus beenden',
    shoppingModeActive: 'Einkaufsmodus – Display bleibt an',
    showInput: 'Artikel hinzufügen',
    fromPantry: 'aus dem Vorrat',
    inPantry: 'da',
    inPantryLabel: 'Laut Vorrat schon da',
    fromRecipe: 'aus einem Rezept',
    addedByMe: 'von dir hinzugefügt',
    addedByOther: 'von der anderen Person hinzugefügt',
    added: (name: string) => `„${name}“ steht auf der Liste.`,
    quantityAction: 'Menge',
    removed: (name: string) => `„${name}“ von der Liste genommen.`,
    swipeRemove: 'Entfernen',
    swipeHint: 'Nach links wischen entfernt den Eintrag',
    editHint: 'Lange drücken, um die Menge zu ändern',
    addWithQuantityHint: 'Lange drücken, um vorher die Menge zu wählen',
    syncFailed: 'Abgleich fehlgeschlagen – die Liste bleibt auf diesem Gerät gespeichert.',
    fromText: 'Liste aus Text einfügen',
    fromTextTitle: 'Einkaufsliste aus Text',
    fromImageTitle: 'Einkaufsliste aus Bild',
    fromTextHint:
      'Eine Liste aus WhatsApp, Notizen oder ChatGPT hier einfügen (lange tippen → Einfügen). Die Artikel werden erkannt – danach wählst du aus, was auf die Liste kommt.',
    fromTextLabel: 'Text',
    fromTextApply: 'Erkennen',
    fromTextNothing: 'Darin wurde nichts zum Einkaufen erkannt.',
    fromTextBusy: 'Liste wird erkannt … das dauert ein paar Sekunden.',
    fromImageBusy: 'Liste wird aus dem Bild gelesen … das dauert ein paar Sekunden.',
    fromImageFailed:
      'Das Bild ließ sich nicht lesen (keine Verbindung zur KI oder keine Liste erkannt). Text stattdessen hier einfügen.',
    cancel: 'Abbrechen',
    previewTitle: 'Erkannte Artikel',
    previewNew: 'neuer Artikel',
    previewOnList: 'steht schon drauf',
    previewFallback: 'KI nicht erreichbar – einfache Erkennung verwendet, bitte prüfen.',
    previewConfirm: (n: number) => (n === 1 ? '1 Artikel hinzufügen' : `${n} Artikel hinzufügen`),
    importedCount: (n: number) =>
      n === 1 ? '1 Artikel auf die Liste gesetzt.' : `${n} Artikel auf die Liste gesetzt.`,
  },
  quantity: {
    title: (name: string) => `Menge für ${name}`,
    editTitle: (name: string) => `${name} bearbeiten`,
    categoryLabel: 'Kategorie (gilt für den Artikel)',
    remove: 'Von der Liste nehmen',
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
  reminders: {
    channel: 'MHD-Erinnerungen',
    title: (count: number) =>
      count === 1 ? 'Bald verbrauchen' : `${count} Sachen bald verbrauchen`,
    body: (items: { name: string; daysLeft: number }[]) =>
      items.map((i) => `${i.name} (${i.daysLeft === 0 ? 'heute' : 'morgen'})`).join(', '),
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
    createdItem: (name: string, location: string | null) =>
      `„${name}“ neu angelegt (${location ?? 'ohne Lagerort'}).`,
    bestBefore: (date: string) => `MHD ${date}`,
    statusHint: 'Antippen schaltet weiter: da, knapp, leer',
    statusLabel: (status: string) => `Status: ${status}`,
    putOnList: (name: string) => `„${name}“ steht jetzt auf der Einkaufsliste.`,
    stillOnList: (name: string) => `„${name}“ steht schon auf der Einkaufsliste.`,
    usedUp: (name: string) => `„${name}“ ist aufgebraucht und wird nicht nachgekauft.`,
    dontRestock: 'Nicht nachkaufen',
    notRestocked: (name: string) => `„${name}“ wird nicht mehr automatisch nachgekauft.`,
    takenOffList: (name: string) => `„${name}“ ist wieder da – von der Liste genommen.`,
    onList: 'Steht auf der Einkaufsliste',
    swipeEmpty: 'leer',
    swipeHint: 'Nach links wischen setzt auf leer',
    undo: 'Rückgängig',
    detailsHint: 'Lange drücken für Lagerort, MHD und Einstellungen',
    untracked: (name: string) => `„${name}“ wird nicht mehr im Vorrat geführt.`,
    groupByLocation: 'Lagerort',
    groupByStatus: 'Status',
    search: 'Im Vorrat suchen',
    searchPlaceholder: 'Im Vorrat suchen …',
    statusGroups: { empty: 'Leer', low: 'Knapp', available: 'Da' },
    noMatches: (query: string) => `Nichts im Vorrat passt zu „${query}“.`,
    expiringTitle: 'Zuerst verbrauchen',
    cookWith: {
      button: (count: number) =>
        count === 1 ? 'Damit kochen · 1 Rezept' : `Damit kochen · ${count} Rezepte`,
      title: 'Damit kochen',
      /** „nutzt Basilikum, Gurke · 2 fehlen“ bzw. „… · Alles da“. */
      description: (uses: string[], missing: number) =>
        `nutzt ${uses.join(', ')} · ${
          missing === 0 ? 'Alles da' : missing === 1 ? '1 fehlt' : `${missing} fehlen`
        }`,
      close: 'Schließen',
    },
    expiringLabel: (count: number) =>
      count === 1 ? '1 Artikel läuft bald ab' : `${count} Artikel laufen bald ab`,
    counts: { tracked: 'geführt', expiring: 'MHD-Warnungen', short: 'knapp/leer' },
    countLabel: (count: number, label: string) => `${count} ${label}`,
    countHint: { tracked: 'Zeigt den ganzen Vorrat', other: 'Filtert die Liste' },
    noneOfCount: { expiring: 'Nichts läuft bald ab.', short: 'Nichts ist knapp oder leer.' },
    expiredSince: (date: string) => `abgelaufen seit ${date}`,
    expiresToday: 'MHD heute',
    expiresIn: (date: string, days: number) =>
      days === 1 ? `MHD ${date} · morgen` : `MHD ${date} · in ${days} Tagen`,
  },
  pantryDetails: {
    lastPurchase: (date: string, quantity: string | null) =>
      quantity ? `Zuletzt gekauft: ${quantity} am ${date}` : `Zuletzt gekauft am ${date}`,
    location: 'Lagerort',
    noLocation: 'Ohne Lagerort',
    bestBefore: 'Mindesthaltbarkeit',
    presets: { days3: '+3 Tage', week1: '+1 Woche', month1: '+1 Monat' },
    removeBestBefore: 'Kein MHD',
    dateLabel: 'Datum (TT.MM.JJ)',
    invalidDate: 'Bitte ein Datum wie 16.12. oder 16.12.27 eingeben.',
    setDate: 'Übernehmen',
    dontRestock: 'Nicht nachkaufen',
    dontRestockHint:
      'Kommt nicht von selbst auf die Liste. Ist nichts mehr da, verschwindet der Artikel hier bis zum nächsten Kauf.',
    untrack: 'Nicht im Vorrat führen',
    done: 'Fertig',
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
    signOutPendingText: (count: number) =>
      count === 1
        ? '1 Änderung ist noch nicht übertragen. Sie bleibt auf diesem Handy und wird erst gesendet, wenn du dich hier wieder anmeldest.'
        : `${count} Änderungen sind noch nicht übertragen. Sie bleiben auf diesem Handy und werden erst gesendet, wenn du dich hier wieder anmeldest.`,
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
    shoppingView: 'Ansicht der Einkaufsliste',
    shoppingViewHint:
      'Kacheln zeigen mehr auf einen Blick, die Liste erlaubt Wischen zum Entfernen',
    shoppingViewTiles: 'Kacheln',
    shoppingViewList: 'Liste',
    locations: 'Lagerorte',
    locationsHint: 'Anlegen, umbenennen, sortieren',
    expiryDays: 'Läuft bald ab',
    expiryDaysHint: 'Hinweis im Vorrat, wenn das MHD so nah ist',
    expiryDayOption: (days: number) => (days === 1 ? '1 Tag' : `${days} Tage`),
    reminder: 'Erinnerung ans MHD',
    reminderHint: 'Benachrichtigung am Tag, bevor etwas abläuft',
    reminderDenied:
      'Benachrichtigungen sind aus – in den Android-Einstellungen für Küchenzettel erlauben',
    reminderHour: (hour: number) => `${hour} Uhr`,
    profile: 'Haushaltsprofil',
    profileSummary: (answered: number, total: number) =>
      answered === 0
        ? 'Was ihr esst und mögt – für bessere Vorschläge'
        : `${answered} von ${total} Angaben`,
    accountSection: 'Konto',
    signedInAs: (email: string) => `Angemeldet als ${email}`,
    infoSection: 'Info',
    version: (version: string, updated: string | null) =>
      updated ? `Version ${version} · Update vom ${updated}` : `Version ${version}`,
    releaseNotes: 'Neuigkeiten',
    releaseNotesHint: (date: string) => `Was sich zuletzt geändert hat (${date})`,
  },
  /**
   * Neuigkeiten in den Einstellungen – neueste zuerst. Bei jeder Veröffentlichung (OTA oder
   * Build) mit Nutzer-sichtbaren Änderungen oben einen Eintrag ergänzen: kurz, aus Sicht der Nutzer.
   */
  releaseNotes: {
    title: 'Neuigkeiten',
    close: 'Schließen',
    entries: [
      {
        date: '27.12.2026',
        items: [
          'Kassenbon: Die App merkt sich jetzt, was ihr für die Artikel bezahlt habt, und zeigt die Preise beim Abgleichen. Das ist die Grundlage für die geplante Auswertung eurer Ausgaben. Frühere Bons einfach noch einmal teilen, dann werden ihre Preise nachgetragen.',
          'Vorrat filtern: Tippt oben auf „MHD-Warnungen“ oder „knapp/leer“, um nur diese Artikel zu sehen. „geführt“ (oder nochmal tippen) zeigt wieder alles.',
          'Nicht nachkaufen: Wird etwas knapp oder leer, könnt ihr direkt im Hinweis unten sagen, dass es nicht wieder auf die Liste soll (z. B. Rinderfilet). Aufgebraucht verschwindet es aus dem Vorrat und kommt mit dem nächsten Kauf zurück. Umstellen: im Vorrat lange auf den Artikel drücken.',
          'MHD: Was leer oder nicht mehr im Vorrat ist, wird nicht mehr als ablaufend gemeldet – weder unter „Zuerst verbrauchen“ noch als Benachrichtigung. Schon angezeigte Benachrichtigungen verschwinden.',
          'Nachkauf: Kauft ihr etwas nach, verschwindet das alte MHD – der frische Artikel gilt nicht mehr sofort als abgelaufen.',
        ],
      },
      {
        date: '23.12.2026',
        items: [
          'Mengen: Setzt ihr beide gleichzeitig denselben Artikel auf die Liste, bleiben beide Mengen erhalten („1 l; 2 l“).',
          'Abmelden: Die App sagt euch vorher, wenn noch Änderungen nicht übertragen sind.',
          'Fehler: Stürzt etwas ab, erscheint eine Meldung mit „Neu laden“ statt eines leeren Bildschirms. Auch beim Kassenbon werden Fehler jetzt angezeigt.',
          'Abgleich: Legt ihr beide gleichzeitig denselben neuen Artikel an, bleibt der Abgleich nicht mehr hängen.',
          'Kassenbon teilen: Der Bildschirm bleibt nach dem Teilen aus der Kaufland-App nicht mehr leer.',
          'Kassenbon: Die KI ordnet abgekürzte Produktnamen zu, ihr müsst nur noch wenige bestätigen.',
        ],
      },
      {
        date: '22.12.2026',
        items: [
          'Kassenbon abgleichen: Den digitalen Bon aus der Kaufland-App an Küchenzettel teilen – die App trägt die gekauften Mengen ein, ergänzt Spontankäufe im Vorrat und zeigt, was abgehakt war, aber nicht auf dem Bon steht. Beim ersten Bon bestätigt ihr die Zuordnung, danach merkt sie sich die App. Kommt mit dem nächsten App-Update.',
          'Ohne Netz startet die App jetzt immer mit eurer Liste – vorher konnte nach längerer Pause die Anmeldeseite erscheinen.',
          'Rezept aus Link: Klappt jetzt auch, wenn die App zum Link noch den Titel mitschickt (z. B. Chefkoch).',
          'Rezept-Import: Zutaten mit doppelten Klammern (z. B. „Öl (neutrales (z. B. Sonnenblumenöl))“) werden richtig erkannt.',
        ],
      },
      {
        date: '21.12.2026',
        items: [
          'Rezept aus Link: Einen Link von Chefkoch & Co. an Küchenzettel teilen oder unter „Neues Rezept → Aus Link oder Text einfügen“ einfügen – Titel, Portionen, Zeit, Zutaten, Schritte und Kategorie werden übernommen. Englische Seiten übersetzt die KI.',
          'Rezeptkategorien: Im Rezept Kategorien wie Hauptgericht, Pasta oder Suppe wählen (mehrere möglich). Im Rezepte-Tab filtert eine Leiste nach Kategorie oder „Schnell“ (bis 30 min).',
          '„Was koche ich?“ im Rezepte-Tab (und „Ideen per KI“ im Vorrat): Die KI schlägt drei Gerichte vor, die euren Vorrat nutzen – bald Ablaufendes zuerst, passend zum Haushaltsprofil. Übernehmen als Rezept oder direkt einplanen.',
          'Haushaltsprofil in den Einstellungen: Ernährung, Unverträglichkeiten, was ihr mögt und nicht mögt, Kochzeit und Reste. Gilt für euch beide und hilft bald bei Rezeptvorschlägen.',
          'Erinnerung ans MHD: In den Einstellungen einschalten, dann meldet sich die App am Tag, bevor etwas abläuft (Uhrzeit wählbar). Kommt mit dem nächsten App-Update.',
          '„Damit kochen“ im Vorrat: Unter „Zuerst verbrauchen“ zeigt ein Knopf die Rezepte, die bald ablaufende Zutaten verbrauchen – die mit den meisten zuerst.',
          'Frisches Obst, Gemüse und Kräuter bekommen beim Einkaufen automatisch ein geschätztes MHD (z. B. Basilikum 4 Tage, Gurke 5, Tomaten 7) und erscheinen rechtzeitig unter „Zuerst verbrauchen“. Ändern wie gewohnt in der Detailansicht.',
          'Neues App-Symbol: Einkaufswagen mit Gabel (kommt mit dem nächsten App-Update, nicht per Schnell-Update).',
          'Neues Aussehen (Teil 6): Einstellungen als Karten, Hauptaktion in Dialogen gefüllt, Aktionen eines Planeintrags als Liste mit rotem „Entfernen“.',
          'Neues Aussehen (Teil 5): Plan mit Wochenleiste (Antippen springt zum Tag, Punkt = etwas geplant), breiter Knopf „Fehlendes für die Woche“ und Tage als Karten mit „Eintragen“.',
          'Neues Aussehen (Teil 4): Rezepte als Karten mit „Alles da“ bzw. „N fehlen“, grüner Knopf „Neues Rezept“; im Rezept Zutaten als Karte und nummerierte Schritte.',
          'Neues Aussehen (Teil 3): Der Vorrat zeigt oben Kennzahlen (geführt, MHD-Warnungen, knapp/leer), darunter „Zuerst verbrauchen“ und die Lagerorte als Karten.',
          'Neues Aussehen (Teil 2): Einkaufsliste mit größeren, linksbündigen Kacheln, Bereichstiteln mit Anzahl, gefülltem Eingabefeld und „Zuletzt gekauft“ als Karte.',
          'Neues Aussehen (Teil 1): Salbeigrün und Graphit statt Grau und Orange, gedämpftere Bereichsfarben, große Titel oben links – in der Liste mit der Zahl offener Artikel – und eine Markierung für den aktiven Tab.',
        ],
      },
      {
        date: '20.12.2026',
        items: [
          'Portionen anpassen: Im Rezept rechnet ein Regler die Mengen um, im Plan lassen sich Portionen je Mahlzeit festlegen – „Fehlende auf die Liste“ und „Fehlendes für die Woche“ übernehmen die umgerechneten Mengen.',
          'Fehlendes für die Woche: Der Einkaufswagen oben im Plan sammelt die Zutaten aller geplanten Rezepte (ab heute, ohne Reste) und setzt die fehlenden auf einmal auf die Liste – mit dem Rezept als Hinweis.',
          'Reste einplanen: Einen Eintrag im Plan gedrückt halten → „Reste einplanen“ trägt „Reste: …“ für einen späteren Tag ein (Vorschlag: morgen, gleiche Mahlzeit). Wird das Gericht entfernt, verschwinden die Reste mit.',
          'Essensplan als Kalender: Das Symbol oben rechts im Plan schaltet auf ein Wochenraster um (je Tag eine Zeile, Mittag und Abend nebeneinander). Leere Zelle antippen trägt ein; die Wahl merkt sich das Handy.',
          'Essensplan: Neuer Tab „Plan“ für die nächsten 7 Tage, mittags und abends. Rezept oder freien Text eintragen, antippen öffnet das Rezept, lange drücken verschiebt oder entfernt. Im Rezept plant „Einplanen“ (Kalender oben) es direkt ein.',
          'Screenshots teilen: Einen Screenshot (z. B. einer Instagram-Beschreibung) oder ein Foto über „Teilen“ → Küchenzettel schicken – die KI liest Rezept oder Einkaufsliste direkt aus dem Bild.',
        ],
      },
      {
        date: '19.12.2026',
        items: [
          'Teilen: Rezepte und Einkaufslisten aus Instagram, ChatGPT, Claude oder WhatsApp über „Teilen“ → Küchenzettel direkt importieren. Geteilte Links werden als Quelle im Rezept gespeichert.',
          'Einkaufsliste als Kacheln: deutlich mehr Einträge auf einen Blick. Antippen hakt ab, lange drücken ändert Menge oder nimmt von der Liste. Umschalten auf die kompakte Liste in den Einstellungen.',
          'Lange Komma-Listen („Butter, Joghurt, Feta, …“) werden auch ohne KI erkannt.',
          'Neues Design: ruhiges Grau statt Lila, und jeder Ladenbereich hat auf der Einkaufsliste seine eigene Farbe.',
          'Einkaufsliste aus Text: Sorten bleiben erhalten (z. B. Dijon-Senf, Weißer Balsamico), kopierte Tabellen und „je 1 Packung“ werden richtig aufgeteilt.',
          'Import rückgängig machen: Nach dem Übernehmen einer Liste nimmt „Rückgängig“ im Hinweis alles wieder zurück.',
        ],
      },
      {
        date: '18.12.2026',
        items: [
          'Einkaufsliste aus Text: Liste aus WhatsApp, Notizen oder ChatGPT einfügen, erkannte Artikel auswählen und übernehmen (Knopf neben dem Einkaufswagen).',
        ],
      },
      {
        date: '16.12.2026',
        items: [
          'Rezept aus Text: Instagram- oder ChatGPT-Text einfügen – die KI füllt das Formular aus.',
          'Englische Rezepte werden beim KI-Import übersetzt, Einheiten in g, ml und °C umgerechnet.',
          'Neuigkeiten und Version in den Einstellungen.',
        ],
      },
      {
        date: '15.12.2026',
        items: [
          'Rezepte anlegen, bearbeiten und löschen.',
          'Rezepte zeigen, welche Zutaten laut Vorrat da sind.',
          '„Fehlende auf die Liste“ setzt fehlende Zutaten auf die Einkaufsliste.',
          '„Gekocht“ fragt, welche Zutaten jetzt knapp oder leer sind.',
          'Vorrat: Detailansicht, Ablauf-Hinweise, Suche und eigene Lagerorte.',
          'Liste: zeigt, was laut Vorrat schon da ist; Kategorie ändern; neue Artikel bekommen Kategorie und Lagerort vorgeschlagen.',
        ],
      },
      {
        date: '14.12.2026',
        items: [
          'Erste Version auf beiden Handys.',
          'Vorrat mit da/knapp/leer – knappe und leere Artikel landen automatisch auf der Liste.',
        ],
      },
    ],
  },
  categories: {
    title: 'Kategorien',
    intro:
      'Die Liste zeigt die Kategorien in dieser Reihenfolge – am besten wie euer Weg durch den Laden.',
    moveUp: (name: string) => `${name} nach oben`,
    moveDown: (name: string) => `${name} nach unten`,
    empty: 'Noch keine Kategorien auf diesem Gerät.',
  },
  suggest: {
    title: 'Was koche ich?',
    open: 'Was koche ich? – Vorschläge aus dem Vorrat',
    ideas: 'Ideen per KI',
    intro:
      'Die KI schlägt drei Gerichte vor, die euren Vorrat nutzen – was bald abläuft, zuerst. Das Haushaltsprofil wird beachtet.',
    profileHint: 'Tipp: Im Haushaltsprofil angeben, was ihr esst und mögt.',
    profileLink: 'Zum Profil',
    wish: 'Wunsch (optional)',
    wishPlaceholder: 'z. B. etwas Schnelles, Suppe, ohne Ofen',
    fetch: 'Vorschläge holen',
    more: 'Andere Vorschläge',
    loading: 'Die KI überlegt … das dauert etwa 10–15 Sekunden.',
    errors: {
      offline: 'Keine Verbindung zur KI. Ist das Handy online?',
      notConfigured: 'Die KI ist gerade nicht verfügbar.',
      busy: 'Gerade zu viele Anfragen – bitte gleich noch einmal versuchen.',
      failed: 'Das hat nicht geklappt. Bitte noch einmal versuchen.',
    },
    withoutAi: 'Ohne KI: „Damit kochen“ im Vorrat zeigt eure eigenen Rezepte mit bald Ablaufendem.',
    allThere: 'Alles da',
    missing: (names: string[]) => `Fehlt: ${names.join(', ')}`,
    details: 'Zutaten und Schritte',
    hideDetails: 'Weniger anzeigen',
    ingredient: (name: string, quantity: string) => (quantity ? `${name} – ${quantity}` : name),
    optional: '(optional)',
    take: 'Übernehmen',
    plan: 'Einplanen',
    planned: (day: string) => `Eingeplant für ${day} und als Rezept gespeichert`,
  },
  profile: {
    title: 'Haushaltsprofil',
    intro:
      'Gilt für euren ganzen Haushalt. Die KI bekommt diese Angaben bei Rezeptvorschlägen mit. Alles ist freiwillig.',
    dietSection: 'Ernährung',
    diets: {
      omnivore: 'Alles',
      vegetarian: 'Vegetarisch',
      pescetarian: 'Pescetarisch',
      vegan: 'Vegan',
    },
    tasteSection: 'Geschmack',
    intolerances: 'Unverträglichkeiten',
    intolerancesPlaceholder: 'z. B. Laktose, Nüsse',
    dislikes: 'Mögen wir nicht',
    dislikesPlaceholder: 'z. B. Rosenkohl, Koriander',
    favorites: 'Mögen wir gern',
    favoritesPlaceholder: 'z. B. italienisch, Currys, Ofengemüse',
    timeSection: 'Kochzeit',
    weekday: 'Werktags',
    weekend: 'Am Wochenende',
    cookingTime: (minutes: number) => (minutes >= 60 ? '60+ min' : `${minutes} min`),
    leftovers: 'Reste erwünscht',
    leftoversHint: 'Einmal kochen, zweimal essen',
  },
  locations: {
    title: 'Lagerorte',
    intro:
      'Der Vorrat ist nach diesen Lagerorten gruppiert, in dieser Reihenfolge. Antippen benennt um.',
    add: 'Lagerort hinzufügen',
    renameTitle: 'Lagerort umbenennen',
    renameHint: 'Antippen zum Umbenennen',
    nameLabel: 'Name',
    save: 'Speichern',
    cancel: 'Abbrechen',
    delete: 'Löschen',
    deleteTitle: (name: string) => `„${name}“ löschen?`,
    deleteText: (count: number) =>
      count === 0
        ? 'Hier liegt gerade nichts.'
        : count === 1
          ? '1 Eintrag im Vorrat steht danach unter „Ohne Lagerort“.'
          : `${count} Einträge im Vorrat stehen danach unter „Ohne Lagerort“.`,
    problems: {
      empty: 'Bitte einen Namen eingeben.',
      duplicate: 'Diesen Lagerort gibt es schon.',
    },
  },
  recipes: {
    searchPlaceholder: 'Rezept oder Zutat suchen …',
    /** Kategorien (Schlüssel aus domain/recipeCategories.ts) und Filter der Übersicht. */
    categories: {
      breakfast: 'Frühstück',
      main: 'Hauptgericht',
      pasta: 'Pasta',
      soup: 'Suppe & Eintopf',
      salad: 'Salat',
      side: 'Beilage',
      snack: 'Snack',
      baking: 'Backen',
      dessert: 'Dessert',
    },
    filterAll: 'Alle',
    filterQuick: 'Schnell',
    filterLabel: (label: string, count: number) => `${label} (${count})`,
    noMatchesFilter: (label: string) => `Keine Rezepte in „${label}“.`,
    count: (n: number) => (n === 1 ? '1 Rezept' : `${n} Rezepte`),
    allThere: 'Alles da',
    servingsCount: (n: number) => (n === 1 ? '1 Portion' : `${n} Portionen`),
    servingsLess: 'Weniger Portionen',
    servingsMore: 'Mehr Portionen',
    servingsReset: 'Wie im Rezept',
    servingsScaled: (n: number) => `Mengen umgerechnet (Rezept: ${n})`,
    missingCount: (n: number) => (n === 1 ? '1 fehlt' : `${n} fehlen`),
    /** Zeile unter den Eckdaten: „Alles da“ bzw. „3 fehlen · 5 da“. */
    availability: (available: number, missing: number) => {
      if (missing === 0) return 'Alles da';
      const missingText = missing === 1 ? '1 fehlt' : `${missing} fehlen`;
      return available === 0 ? missingText : `${missingText} · ${available} da`;
    },
    /** Vorratsstatus einer Zutat (D2); „untracked“ = Artikel wird nicht im Vorrat geführt. */
    ingredientStatus: {
      available: 'da',
      low: 'knapp',
      empty: 'leer',
      unknown: 'nicht im Vorrat',
      untracked: 'nicht im Vorrat geführt',
    },
    /** Rezept → Einkaufsliste (D3). */
    toList: 'Fehlende auf die Liste',
    toListTitle: 'Auf die Einkaufsliste',
    toListConfirm: (n: number) => (n === 1 ? '1 Artikel hinzufügen' : `${n} Artikel hinzufügen`),
    onList: 'steht auf der Liste',
    addedToList: (n: number) =>
      n === 1 ? '1 Artikel auf der Liste' : `${n} Artikel auf der Liste`,
    showList: 'Anzeigen',
    /** Gekocht (D4). */
    cooked: 'Gekocht',
    cookedTitle: 'Gekocht',
    cookedHint: 'Was ist jetzt knapp oder leer? Ohne Auswahl bleibt alles, wie es ist.',
    cookedSave: (n: number) =>
      n === 0 ? 'Fertig' : n === 1 ? '1 Zutat aktualisieren' : `${n} Zutaten aktualisieren`,
    cookedDone: (n: number) =>
      n === 1 ? '1 Zutat im Vorrat aktualisiert' : `${n} Zutaten im Vorrat aktualisiert`,
    undo: 'Rückgängig',
    add: 'Neues Rezept',
    empty: 'Noch keine Rezepte. Mit „Neues Rezept“ legt ihr das erste an.',
    noMatches: (query: string) => `Kein Rezept passt zu „${query}“.`,
    /** „4 Portionen · 30 min · 7 Zutaten“ – nicht angegebene Teile fallen weg. */
    meta: (servings: number | null, minutes: number | null, ingredients?: number) =>
      [
        servings === null ? null : servings === 1 ? '1 Portion' : `${servings} Portionen`,
        minutes === null ? null : `${minutes} min`,
        ingredients === undefined ? null : ingredients === 1 ? '1 Zutat' : `${ingredients} Zutaten`,
      ]
        .filter(Boolean)
        .join(' · '),
    ingredientsTitle: 'Zutaten',
    stepsTitle: 'Zubereitung',
    notesTitle: 'Notizen',
    optional: 'optional',
    noIngredients: 'Noch keine Zutaten.',
    noSteps: 'Noch keine Schritte.',
    edit: 'Bearbeiten',
    delete: 'Löschen',
    cancel: 'Abbrechen',
    deleteTitle: (title: string) => `„${title}“ löschen?`,
    deleteText: 'Zutaten und Schritte werden mit gelöscht. Die Artikel bleiben im Katalog.',
  },
  /** Essensplanung (V2): Plan-Tab, Eintragen, Verschieben, Einplanen aus dem Rezept. */
  plan: {
    meals: { lunch: 'Mittag', dinner: 'Abend' },
    weekdays: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    relative: { today: 'Heute', tomorrow: 'Morgen', yesterday: 'Gestern' },
    /** „Heute · So 20.12.“ bzw. „Mo 21.12.“ */
    dayTitle: (relative: string | null, weekday: string, date: string) =>
      relative ? `${relative} · ${weekday} ${date}` : `${weekday} ${date}`,
    range: (from: string, to: string) => `${from} – ${to}`,
    previousWeek: 'Woche zurück',
    nextWeek: 'Woche vor',
    thisWeek: 'Ab heute',
    add: 'Eintragen',
    searchPlaceholder: 'Rezept suchen oder Text eingeben …',
    addFreeText: (text: string) => `„${text}“ eintragen`,
    noRecipes: 'Noch keine Rezepte – Text eingeben, z. B. „Pizza bestellen“.',
    noMatches: 'Kein Rezept passt – als Text eintragen?',
    deletedRecipe: 'Rezept gelöscht',
    openRecipe: 'Rezept öffnen',
    move: 'Verschieben',
    remove: 'Entfernen',
    removed: (title: string) => `„${title}“ entfernt`,
    undo: 'Rückgängig',
    cancel: 'Abbrechen',
    moveTitle: (title: string) => `„${title}“ verschieben`,
    moveConfirm: 'Verschieben',
    moved: (day: string) => `Verschoben auf ${day}`,
    schedule: 'Einplanen',
    scheduleTitle: (title: string) => `„${title}“ einplanen`,
    scheduled: (day: string) => `Eingeplant für ${day}`,
    showPlan: 'Anzeigen',
    weekToList: 'Fehlendes für die Woche',
    servings: 'Portionen',
    servingsTitle: (title: string) => `Portionen: ${title}`,
    servingsInRecipe: (n: number) => `Im Rezept: ${n === 1 ? '1 Portion' : `${n} Portionen`}`,
    servingsSave: 'Übernehmen',
    servingsShort: (title: string, n: number) => `${title} · ${n} P.`,
    weekToListNothing: 'Keine Rezepte ab heute geplant – Freitext und Reste kaufen nichts ein.',
    leftovers: 'Reste einplanen',
    leftoversTitle: (title: string) => `Reste von „${title}“ einplanen`,
    leftoversConfirm: 'Einplanen',
    leftoversLabel: (title: string) => `Reste: ${title}`,
    leftoversScheduled: (day: string) => `Reste eingeplant für ${day}`,
    removedWithLeftovers: (title: string) => `„${title}“ samt Resten entfernt`,
    leftoversTooEarly: 'Reste gibt es erst nach dem Kochen.',
    showCalendar: 'Als Kalender anzeigen',
    showList: 'Als Liste anzeigen',
  },
  /** Teilen aus anderen Apps (Android-Teilen-Menü, M3b Schritt 3). */
  receipt: {
    title: 'Kassenbon',
    loading: 'Kassenbon wird gelesen … ein großer Einkauf braucht bis zu einer halben Minute.',
    failed:
      'Diesen Bon kann die App nicht lesen. Bisher klappt es mit dem PDF aus der Kaufland-App (Bon öffnen → Teilen).',
    error:
      'Beim Abgleichen ist etwas schiefgegangen, gespeichert wurde nichts. Bitte den Bon noch einmal teilen.',
    saveFailed:
      'Speichern hat nicht geklappt, es wurde nichts übernommen. Bitte noch einmal versuchen.',
    summary: (date: string, count: number, total: string) =>
      `Einkauf vom ${date} · ${count} Produkte · ${total}`,
    incomplete:
      'Die gelesenen Beträge ergeben nicht die Summe auf dem Bon – es kann etwas fehlen. Bitte genau prüfen.',
    withoutAi:
      'Die KI war nicht (ganz) erreichbar, deshalb ist mehr zu prüfen. Was ihr bestätigt, merkt sich die App.',
    sectionUnclear: 'Bitte prüfen',
    hintUnclear:
      'Haken setzen, wenn der Vorschlag stimmt, sonst über den Stift ändern – die App merkt es sich für den nächsten Bon. Ohne Haken wird die Zeile übersprungen.',
    sectionChecked: 'Abgehakt und auf dem Bon',
    sectionExtra: 'Nur auf dem Bon',
    hintExtra: 'Kommt mit Haken in den Vorrat.',
    sectionMissing: 'Abgehakt, aber nicht auf dem Bon',
    hintMissing:
      'Doch nicht gekauft? Mit Haken kommt es zurück auf die Liste, im Vorrat auf „leer“.',
    newItem: 'neuer Artikel',
    edit: (name: string) => `${name} zuordnen`,
    confirm: (n: number) => (n === 0 ? 'Übernehmen' : `${n} übernehmen`),
    saved: (n: number) => (n === 1 ? '1 Artikel übernommen.' : `${n} Artikel übernommen.`),
    toList: 'Zur Einkaufsliste',
    editTitle: 'Artikel zuordnen',
    onReceiptAs: (name: string) => `Auf dem Bon: ${name}`,
    itemLabel: 'Artikel',
    quantityLabel: 'Menge',
    cancel: 'Abbrechen',
    apply: 'Übernehmen',
  },
  share: {
    title: 'An Küchenzettel geteilt',
    receiptQuestion:
      'Ein PDF: Als Kassenbon vergleicht die App es mit dem Einkauf und trägt die Mengen ein. Gelesen wird es auf dem Handy; an die KI gehen nur Produkt- und Artikelnamen.',
    asReceipt: 'Kassenbon abgleichen',
    question: 'Was soll damit passieren?',
    imageQuestion: 'Ein Bild – die KI liest das Rezept oder die Liste daraus. Was ist es?',
    linkOnly:
      'Ein Link: Als Rezept holt die App das Rezept von der Seite (z. B. Chefkoch) und speichert den Link als Quelle. Klappt das nicht – etwa bei Instagram –, fügst du den Rezepttext danach ein.',
    asRecipe: 'Als Rezept',
    toList: 'Auf die Liste',
    cancel: 'Abbrechen',
  },
  recipeForm: {
    newTitle: 'Neues Rezept',
    editTitle: 'Rezept bearbeiten',
    save: 'Speichern',
    titleLabel: 'Titel',
    servingsLabel: 'Portionen',
    durationLabel: 'Zeit (min)',
    categoriesTitle: 'Kategorien',
    notesLabel: 'Notizen',
    ingredientsTitle: 'Zutaten',
    ingredientPlaceholder: 'Zutat hinzufügen, z. B. „Hackfleisch 500 g“',
    addNewIngredient: (name: string) => `„${name}“ neu anlegen`,
    alreadyThere: (name: string) => `${name} steht schon in den Zutaten.`,
    quantityLabel: 'Menge',
    optional: 'optional',
    optionalHint: (name: string) => `${name} als optional markieren`,
    removeIngredient: (name: string) => `${name} entfernen`,
    stepsTitle: 'Schritte',
    stepLabel: (n: number) => `Schritt ${n}`,
    addStep: 'Schritt hinzufügen',
    moveUp: (n: number) => `Schritt ${n} nach oben`,
    moveDown: (n: number) => `Schritt ${n} nach unten`,
    removeStep: (n: number) => `Schritt ${n} entfernen`,
    problems: {
      titleEmpty: 'Bitte einen Titel eingeben.',
      servingsInvalid: 'Portionen: bitte eine ganze Zahl ab 1.',
      durationInvalid: 'Zeit: bitte ganze Minuten.',
    },
    fromText: 'Aus Link oder Text einfügen',
    fromTextTitle: 'Rezept aus Link oder Text',
    fromImageTitle: 'Rezept aus Bild',
    fromTextHint:
      'Link zu einer Rezeptseite (z. B. Chefkoch) oder Rezepttext von Instagram, ChatGPT oder Claude hier einfügen (lange tippen → Einfügen). Titel, Zutaten und Schritte werden erkannt – danach bitte prüfen.',
    fromTextLabel: 'Link oder Rezepttext',
    fromTextTip:
      'Tipp: Bei Instagram erst auf die Beschreibung tippen, damit sie ganz aufklappt, dann kopieren.',
    fromTextApply: 'Übernehmen',
    fromTextNothing: 'Darin wurde kein Rezept erkannt.',
    linkFailed:
      'Die Seite ließ sich nicht laden (keine Verbindung oder Seite gesperrt). Rezepttext stattdessen kopieren und hier einfügen.',
    linkNoRecipe:
      'Auf der Seite wurde kein Rezept gefunden. Rezepttext stattdessen kopieren und hier einfügen.',
    fromTextBusy: 'Rezept wird erkannt … das dauert ein paar Sekunden.',
    fromImageBusy: 'Rezept wird aus dem Bild gelesen … das dauert ein paar Sekunden.',
    fromImageFailed:
      'Das Bild ließ sich nicht lesen (keine Verbindung zur KI oder kein Rezept erkannt). Text stattdessen hier einfügen.',
    imported: (ingredients: number, steps: number, newItems: string[], fallback = false) => {
      const counts = `${ingredients === 1 ? '1 Zutat' : `${ingredients} Zutaten`}, ${steps === 1 ? '1 Schritt' : `${steps} Schritte`}`;
      const fresh = newItems.length > 0 ? ` Neu im Katalog: ${newItems.join(', ')}.` : '';
      const simple = fallback ? ' KI nicht erreichbar – einfache Erkennung verwendet.' : '';
      return `Erkannt: ${counts} – bitte prüfen.${fresh}${simple}`;
    },
    newIngredient: 'neu',
    cancel: 'Abbrechen',
    discardTitle: 'Änderungen verwerfen?',
    discardText: 'Die Änderungen sind noch nicht gespeichert.',
    discard: 'Verwerfen',
    keepEditing: 'Weiter bearbeiten',
  },
  crash: {
    title: 'Da ist etwas schiefgegangen',
    text: 'Eure Listen und Vorräte sind auf dem Handy gespeichert. Lade die App neu, dann geht es weiter.',
    reload: 'Neu laden',
  },
  database: {
    migrationFailed: 'Die lokale Datenbank konnte nicht vorbereitet werden.',
  },
  config: {
    missingSupabase:
      'Supabase ist nicht konfiguriert. Bitte .env.local anlegen (siehe .env.example).',
  },
} as const;
