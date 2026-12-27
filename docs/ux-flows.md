# UX-Flows – Küchenzettel

> Entwurf aus der Konzeptphase; das heutige Aussehen beschreibt `redesign.md`. Skizzen bewusst grob; Gestaltung nach Material 3 (React Native Paper), dunkles Design nach System.

## 1. Navigation

```mermaid
flowchart TB
    Start([App-Start]) --> Login{angemeldet?}
    Login -- nein --> Anmelden[Anmelden<br/>Google / Magic Link]
    Anmelden --> Haushalt{Mitglied?}
    Login -- ja --> Tabs
    Haushalt -- nein --> Wahl[Haushalt anlegen<br/>oder Code eingeben]
    Wahl --> Tabs
    Haushalt -- ja --> Tabs

    subgraph Tabs["Untere Tab-Leiste"]
        L[🛒 Liste]
        V[🏠 Vorrat]
        R[📖 Rezepte]
        P[📅 Plan – ab V2]
    end
    Tabs --> E[⚙ Einstellungen<br/>Kategorien, Lagerorte, Artikel, Haushalt, Import]
```

Die App startet immer auf **Liste** (häufigster Anwendungsfall). Einstellungen über das Zahnrad oben rechts.

## 2. Flow „Artikel hinzufügen“

```
┌─────────────────────────────────┐
│ Einkaufsliste        ● offline ⚙│   ← Punkt nur sichtbar wenn offline/ausstehend
├─────────────────────────────────┤
│ [ Artikel hinzufügen…        ]  │   ← immer sichtbar, Tastatur öffnet bei Tipp
│  Milch   Brot   Eier   Butter   │   ← Chips: häufigste, nicht auf der Liste
├─────────────────────────────────┤
│ OBST & GEMÜSE                   │
│  ○ Tomaten          500 g       │
│  ○ Zwiebeln         🏠 knapp    │   ← Quelle Vorrat
│ KÜHLREGAL                       │
│  ○ Joghurt                      │
│  ○ Sahne      200 ml · Lasagne  │   ← Quelle Rezept
├─────────────────────────────────┤
│ ▸ Zuletzt gekauft (14)          │
└─────────────────────────────────┘
```

Beim Tippen:

```
│ [ tom|                       ]  │
│  ┌───────────────────────────┐  │
│  │ Tomaten          🏠 leer  │  │   ← Vorratsstatus als Entscheidungshilfe
│  │ Tomatenmark      🏠 da    │  │
│  │ Dosentomaten              │  │
│  │ + „tom“ als neuer Artikel │  │
│  └───────────────────────────┘  │
```

```mermaid
flowchart LR
    A[Tippen] --> B{Treffer im Katalog?}
    B -- ja --> C[Vorschlag antippen]
    B -- nein --> D[Enter: neuer Artikel]
    D --> E[Kategorie raten<br/>Snackbar: „In Sonstiges – ändern?“]
    C --> F{schon offen auf Liste?}
    E --> G
    F -- ja --> H[Hinweis „steht schon drauf“<br/>ggf. Spezifikation ergänzen]
    F -- nein --> G[Eintrag offen, Feld bleibt fokussiert]
```

## 3. Flow „Einkaufen“

```mermaid
sequenceDiagram
    actor N as Nutzer im Laden
    participant A as App
    N->>A: Liste öffnen (offline)
    A-->>N: Liste nach Ladenbereichen
    loop je Artikel
        N->>A: Tipp auf Eintrag
        A-->>N: durchgestrichen, rutscht nach „Zuletzt gekauft“<br/>Snackbar „Rückgängig“
        Note over A: lokal: Kauf protokolliert, Vorrat → da
    end
    N->>A: Laden verlassen, Netz wieder da
    A->>A: Outbox hochladen
    A-->>N: Offline-Punkt verschwindet
```

- Optional (S): Schalter **„Einkaufsmodus“** – Bildschirm bleibt an, größere Zeilen, Eingabefeld ausgeblendet.
- Fehlt im Laden etwas Unerwartetes, wird es ganz normal über das Eingabefeld ergänzt.

## 4. Flow „Vorrat aktualisieren“

```
┌─────────────────────────────────┐
│ Vorrat                🔍  ⇅  ⚙  │   ⇅ = gruppieren nach Lagerort / Status
├─────────────────────────────────┤
│ ⚠ Läuft bald ab (3)          ›  │   ← Banner nur wenn Einträge vorhanden
├─────────────────────────────────┤
│ KÜHLSCHRANK                     │
│  Milch         [da]    MHD 16.12│
│  Butter        [knapp]          │
│  Joghurt       [da]  ⚠ MHD 14.12│
│ VORRATSSCHRANK                  │
│  Nudeln        [da]             │
│  Reis          [leer] 🛒        │   ← 🛒 = steht auf der Einkaufsliste
├─────────────────────────────────┤
│ [ Zum Vorrat hinzufügen…     ]  │
└─────────────────────────────────┘
```

```mermaid
flowchart LR
    T[Tipp auf Status-Chip] --> S{neuer Status}
    S -- knapp / leer --> L[automatisch auf Liste<br/>Snackbar „Auf die Liste gesetzt · Rückgängig“]
    S -- da --> X[automatischen Listeneintrag entfernen]
    W[Wischen] --> Leer[Status leer] --> L
    LP[Langes Drücken] --> D[Details: Lagerort, MHD,<br/>„nicht automatisch auf Liste“]
```

MHD-Auswahl im Detailblatt:

```
│ MHD:  [ +3 Tage ] [ +1 Woche ] [ +1 Monat ] [ 📅 ] [ ✕ ] │
```

## 5. Flow „Rezept → Einkaufsliste“

```
┌─────────────────────────────────┐
│ ← Lasagne                ✎  ⋮   │
│ 4 Portionen · 60 min            │
│ ✓ 5 da · ✗ 3 fehlen             │
├─────────────────────────────────┤
│ ZUTATEN                         │
│  ✓ Nudelplatten   250 g         │
│  ✗ Hackfleisch    500 g   leer  │
│  ~ Zwiebel        1       knapp │
│  ? Ricotta        250 g  unbek. │
│  ✓ Tomaten (Dose) 2             │
├─────────────────────────────────┤
│ ZUBEREITUNG                     │
│  1. …                           │
├─────────────────────────────────┤
│   [ 🛒 Fehlende auf die Liste ]  │
└─────────────────────────────────┘
```

Tipp auf den Button öffnet ein Auswahlblatt:

```
┌─────────────────────────────────┐
│ Auf die Einkaufsliste           │
│  ☑ Hackfleisch   leer           │
│  ☑ Zwiebel       knapp          │
│  ☑ Ricotta       unbekannt      │
│  ☐ Parmesan      optional       │
│  ☐ Nudelplatten  da             │
│                                 │
│        [ 3 Artikel hinzufügen ] │
└─────────────────────────────────┘
```

```mermaid
flowchart LR
    R[Rezept öffnen] --> P[Zutaten mit Vorrat abgleichen<br/>lokal, sofort]
    P --> B[„Fehlende auf die Liste“]
    B --> A[Auswahlblatt, vorausgewählt:<br/>leer, knapp, unbekannt]
    A --> K[Bestätigen]
    K --> L[Listeneinträge offen, Quelle Rezept,<br/>Spezifikation „Menge · Rezeptname“]
    L --> S[Snackbar „3 Artikel auf der Liste · Anzeigen“]
```

## 6. Flow „Rezept anlegen“

```
┌─────────────────────────────────┐
│ ✕ Neues Rezept        Speichern │
├─────────────────────────────────┤
│ Titel   [                    ]  │
│ Portionen [4]   Zeit [30] min   │
│ ZUTATEN                         │
│  [ Zutat suchen… ] [Menge]  +   │   ← gleiche Vorschlagslogik wie Liste
│  ≡ Zwiebel   1           ✕      │
│ SCHRITTE                        │
│  ≡ 1. [                    ]    │
│  + Schritt                      │
│ Notizen [                    ]  │
└─────────────────────────────────┘
```

Später (V3): Oben zusätzlich „🔗 Aus Link“ und „📷 Aus Foto“ – beide führen in dasselbe Formular, vorausgefüllt.

## 7. Flow „Erststart & Einladung“

```mermaid
sequenceDiagram
    actor R as Person 1
    actor F as Person 2
    participant A1 as App (Person 1)
    participant A2 as App (Person 2)
    participant S as Supabase
    R->>A1: Mit Google anmelden
    A1->>S: create_household() + Startdaten
    R->>A1: Einstellungen → „Person einladen“
    A1->>S: Einladung erzeugen
    A1-->>R: Code „K7P2QX“ (teilen per WhatsApp)
    F->>A2: Anmelden → „Code eingeben“
    A2->>S: redeem_invitation("K7P2QX")
    S-->>A2: Mitglied
    A2->>S: Erstsynchronisation
    A2-->>F: Gemeinsame Liste
```

## 8. Spätere Flows (Kurzfassung)

- **Was koche ich? (V3)**: Rezepte-Tab → Button „✨ Vorschläge“ → Ladeanzeige → 3 Karten (Titel, Zeit, „nutzt: Spinat (MHD morgen), Feta“) → „Ansehen“ → „Speichern“ / „Für heute einplanen“ / „Fehlende auf die Liste“.
- **Vorrat per Foto (V3)**: Vorrat-Tab → 📷 → Lagerort wählen → Foto → Liste mit Vorschlägen (☑ Milch → da, ☑ Butter → knapp, ☐ Käse fehlt evtl. → leer) → „Übernehmen“.
- **Wochenplan (V2)**: Plan-Tab → 7 Tage untereinander, je Mahlzeit ein Feld „+ Rezept“; Langes Drücken auf geplantes Rezept → „Reste für morgen einplanen“; oben „🛒 Fehlendes für die Woche“.
