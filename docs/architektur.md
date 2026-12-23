# Architektur – Küchenzettel

> Stand: Phase 1 (Konzept). Leitlinie: so wenig bewegliche Teile wie möglich, Offline zuerst für Liste und Vorrat, Server als sicherer Speicher, KI nur über Supabase Edge Functions (KI-Key nie in der App).

## 1. Überblick

```mermaid
flowchart LR
    subgraph Geraet["Android-Gerät (je Nutzer)"]
        UI["React-Native-UI<br/>(Expo Router, React Native Paper)"]
        Domain["Fachlogik<br/>(Geschäftsregeln, reine TS-Funktionen)"]
        DB[("SQLite lokal<br/>expo-sqlite + Drizzle")]
        Outbox[("Outbox<br/>ausstehende Änderungen")]
        Sync["Sync-Engine<br/>Push / Pull / Realtime"]
        UI --> Domain --> DB
        Domain --> Outbox
        Sync <--> DB
        Sync <--> Outbox
    end

    subgraph Supabase["Supabase (Free Tier)"]
        Auth["Auth"]
        PG[("Postgres + RLS")]
        RT["Realtime"]
        ST["Storage<br/>(Fotos)"]
        API["Edge Functions<br/>(nur KI-Funktionen)"]
    end


    Gemini["Google Gemini API"]

    Sync -- "RPC sync_push / select (HTTPS)" --> PG
    RT -- "Änderungs-Events (WebSocket)" --> Sync
    UI -- "Login" --> Auth
    UI -- "Upload" --> ST
    UI -- "KI-Anfragen + JWT" --> API
    API -- "JWT prüfen" --> Auth
    API --> Gemini
```

### Komponenten

| Komponente | Technik | Aufgabe |
|---|---|---|
| App | Expo SDK (aktuell), TypeScript, Expo Router, React Native Paper (Material 3) | UI, Fachlogik, lokale Datenhaltung, Sync |
| Lokale DB | `expo-sqlite` + Drizzle ORM | Vollständige Kopie der Haushaltsdaten; UI liest *nur* lokal (reaktiv per `useLiveQuery`) |
| Sync-Engine | eigener, kleiner TS-Code (~400 Zeilen, gut testbar) | Outbox hochladen, Änderungen abholen, Realtime-Hinweise verarbeiten |
| Supabase | Postgres, Auth, Realtime, Storage | Quelle der Wahrheit, Zugriffsschutz per RLS |
| KI-Funktionen | Supabase Edge Functions (Deno, TypeScript), `@google/genai`, in `supabase/functions/` | KI: Rezept-Import (ab M3b), später Rezeptvorschläge, Foto-Erkennung. **Nicht** im MVP-Pfad. |
| Google Gemini API | Flash-Lite (Rezept-Import, Kategorie raten), größere Flash-Modelle (Vorschläge, Fotos – wenn Flash-Lite nicht reicht); über das private Google-Cloud-Projekt mit Abrechnung (Vorauszahlung) | Nur aus den Edge Functions aufgerufen |

**Wichtig:** Liste, Vorrat und Rezepte brauchen keinen Server-Code; die App spricht direkt mit Supabase. Edge Functions kommen nur für KI dazu (entschieden 16.12.2026 statt eines eigenen FastAPI-Backends auf Cloud Run – keine zweite Plattform, Anmeldung und Secrets bei Supabase). Fällt die KI aus, funktioniert alles andere weiter.

### React-Native-Konzepte kurz erklärt

- **Expo** ist ein Framework und Werkzeugkasten um React Native: Native Module (SQLite, Kamera, Benachrichtigungen) ohne eigenen Java/Kotlin-Code, Builds in der Cloud (EAS), Updates „over the air“ (JS-Bundle neu laden ohne neues APK).
- **Development Build** statt „Expo Go“: Wir brauchen eigene native Module (z. B. Widget), daher bauen wir einmal eine eigene Entwickler-App, in die dann Code-Änderungen live geladen werden.
- **Expo Router**: Navigation über Dateistruktur (`app/(tabs)/liste.tsx` ⇒ Tab „Liste“), ähnlich wie Routen in FastAPI.
- **Hooks** (`useLiveQuery`, `useState`): Funktionen, mit denen eine Komponente Daten abonniert; ändert sich die lokale DB, rendert die Komponente neu.

## 2. Schichten in der App

```
app/
  app/                 # Screens (Expo Router)
  src/
    domain/            # reine Funktionen: Geschäftsregeln, Normalisierung, Parser „Milch 2 l“
    db/                # Drizzle-Schema (lokal), Migrationen, Repositories
    sync/              # Outbox, Push, Pull, Realtime, Konfliktregeln
    ui/                # wiederverwendbare Komponenten
    lib/               # Supabase-Client, KI-Aufrufe, Texte (de.ts)
```

**Lokale Datenbank (Stand M1, Schritt 2):**
- Schema in `src/db/schema.ts` – dieselben Tabellen- und Spaltennamen wie in Postgres, damit Patches 1:1 passen. SQLite kennt weniger Typen: uuid/Zeitstempel/Datum als Text (ISO), boolean als 0/1, `recipe.tags` als JSON-Text.
- Migrationen erzeugt `drizzle-kit` (`npm run db:generate`); ein kleines Skript bündelt die SQL-Dateien in `src/db/migrations/migrations.ts`, damit Metro sie ohne Babel-/Metro-Sonderkonfiguration lädt. `src/db/DatabaseGate.tsx` spielt sie beim Start ein, solange bleibt der Startbildschirm.
- Schreiben geht über `insertWithOutbox()` (`src/db/outbox.ts`): Zeilen anlegen und je Zeile einen Patch (Spaltennamen wie in Postgres, ohne die vom Server gesetzten `updated_at`/`updated_by`) in die Tabelle `outbox` – in einer Transaktion.
- Startdaten (`src/db/startdata.json`, Story A3): 12 Kategorien, 4 Lagerorte, ~150 Artikel. Eingespielt nur auf dem Gerät, das den Haushalt anlegt – wer beitritt, bekommt den Katalog per Sync, sonst würden die Startdaten Änderungen der anderen Person überschreiben. IDs sind deterministisch (`seedId()`), ein Merker in localStorage holt ein abgebrochenes Einspielen beim nächsten Start nach.

Jede Nutzeraktion ist **eine Funktion in `domain/` + eine lokale Transaktion**: Sie ändert lokale Tabellen und schreibt dieselben Änderungen als Patches in die Outbox. Beispiel „Abhaken“: Listeneintrag ändern, Kauf anlegen, Vorrat auf `available` – drei Patches in einer SQLite-Transaktion.

## 3. Sync- und Offline-Strategie

### 3.1 Entscheidung: eigene, schlanke Sync-Schicht

Betrachtete Optionen:

| Option | Pro | Contra |
|---|---|---|
| **Eigene Sync-Schicht** (SQLite + Outbox + Supabase) ✅ | Volle Kontrolle, keine weitere Plattform, Datenmenge winzig, Konflikte durch Datenmodell entschärft | Eigener Code, muss gut getestet werden |
| PowerSync | Ausgereift, Supabase-Integration | Weiterer Dienst (Konto, Limits, Inaktivitäts-Pausen im Free Tier), mehr Konzepte |
| WatermelonDB + Sync | Bewährt | Eigener Sync-Endpunkt nötig, schwergewichtig, nicht Expo-freundlich |
| Nur Supabase online + Cache (TanStack Query) | Am wenigsten Code | Offline-Schreiben im Laden unzuverlässig – verfehlt Kernanforderung |

Begründung: Bei zwei Nutzern und einigen tausend Zeilen ist ein vollständiger lokaler Spiegel trivial. Durch **deterministische IDs** (ein Listeneintrag bzw. Vorratseintrag je Artikel) und **feldweise Patches** verschwinden fast alle Konfliktfälle, sodass die Sync-Logik klein bleibt. Fällt die Entscheidung später anders, ist die Sync-Schicht austauschbar, weil die UI nur lokal liest.

### 3.2 Ablauf

```mermaid
sequenceDiagram
    participant UI
    participant L as Lokale DB + Outbox
    participant S as Sync-Engine
    participant P as Supabase Postgres
    participant R as Realtime

    UI->>L: Aktion (lokale Transaktion)
    L-->>UI: sofort sichtbar
    S->>L: Outbox lesen (FIFO)
    S->>P: rpc sync_push([patches])
    P-->>S: ok (updated_at je Zeile)
    S->>L: Outbox-Einträge löschen
    P-->>R: Zeile geändert
    R-->>S: Event (anderes Gerät)
    S->>P: select * where updated_at > cursor - 5s
    P-->>S: geänderte Zeilen
    S->>L: einspielen (ausstehende eigene Patches oben drauf)
```

**Push**
- Outbox-Eintrag = `{tabelle, id, felder: {…nur geänderte Spalten…}, client_zeit}`.
- Patches gehen in Outbox-Reihenfolge raus (Pakete zu 200) und werden **nicht** zusammengefasst: Ein Artikel muss vor dem Listeneintrag ankommen, der auf ihn verweist – Zusammenfassen könnte diese Reihenfolge verletzen. Bei der Datenmenge eines Haushalts kostet das nichts.
- Eine Postgres-Funktion `sync_push(patches jsonb)` (security invoker → RLS gilt) macht je Patch: `insert … on conflict (id) do update set <nur die übergebenen Spalten>`. Dadurch werden nur tatsächlich geänderte Felder überschrieben.
- Auslöser: nach jeder Aktion (entprellt 500 ms), beim App-Start, bei Netz-Rückkehr (`@react-native-community/netinfo`), alle 60 s solange Outbox nicht leer.
- `sync_push` spielt jeden Patch in einem eigenen Teilschritt ein (erst `update` der übergebenen Spalten, sonst `insert`) und meldet abgelehnte Patches einzeln mit Index und Fehlercode zurück. Abgelehnte bleiben mit Fehlertext (`outbox.error`) stehen und werden nicht erneut gesendet; die Einstellungen zeigen ihre Anzahl. Netzfehler lassen die Outbox unverändert. Vorübergehende Serverfehler (Deadlock, Sperre, Überlast, Verbindung) brechen den ganzen Aufruf ab: Es wird nichts übernommen, und das Gerät sendet dieselben Patches in derselben Reihenfolge noch einmal.
- Jeder Outbox-Eintrag gehört zu einem Haushalt (`outbox.household_id`). Gesendet wird nur, was zum angemeldeten Haushalt gehört; nach dem Abmelden bleiben offene Änderungen auf dem Gerät liegen (der Dialog weist darauf hin).
- Bei Fehler: exponentieller Backoff (ab M1, Schritt 4).
- Auslöser (`src/sync/SyncProvider.tsx`): App-Start, Vordergrund, Netz-Rückkehr, Realtime-Hinweis, neue Outbox-Einträge (entprellt 500 ms), 60-s-Takt und Wischen nach unten. Ohne Netz laufen keine automatischen Versuche; nach Fehlern Backoff 2 s, 4 s … höchstens 5 min.

**Pull**
- Je Tabelle ein Cursor (`updated_at` der neuesten gesehenen Zeile). Abfrage `updated_at > cursor − 5 s` – die Überlappung fängt Transaktionen ab, die mit leicht älterem Zeitstempel committen; Einspielen ist idempotent.
- Auslöser: App-Start, App kommt in den Vordergrund, Realtime-Event (entprellt 300 ms), Netz-Rückkehr.
- Beim Einspielen: Serverzeile übernehmen, dann noch ausstehende eigene Outbox-Patches für diese Zeile lokal erneut anwenden – so „springt“ die UI nicht zurück.
- Erstsynchronisation: alle Tabellen komplett laden (wenige hundert KB).
- Umsetzung: `src/sync/engine.ts`; Cursor je Haushalt und Tabelle in localStorage, Seiten zu 1000 Zeilen (weitere Seiten per `(updated_at, id)`). Eine Zeile, die lokal nicht passt (derselbe Artikelname unter anderer ID, solange der eigene Artikel noch nicht gesendet ist), wird übersprungen; beim nächsten Push greift die ID-Umleitung (3.3).

**Realtime**
- Abonnement `postgres_changes` auf die Haushaltstabellen, gefiltert auf `household_id`. Events dienen nur als *Hinweis* „es gibt Neues“ → Pull. Vorteil: Kein Sonderpfad, verpasste Events (App im Hintergrund) sind unkritisch.

### 3.3 Konfliktbehandlung

| Situation | Lösung |
|---|---|
| Beide ändern **verschiedene Felder** derselben Zeile | Beide bleiben erhalten (feldweise Patches). |
| Beide ändern **dasselbe Feld** | Letzter beim Server angekommener Patch gewinnt (Last-Writer-Wins). Bei Status-Feldern fachlich unkritisch. |
| Beide setzen denselben Artikel offline auf die Liste | Gleiche deterministische ID → beide Patches landen auf derselben Zeile; Spezifikationen werden zusammengeführt (siehe unten). |
| Beide legen offline denselben **neuen Artikel** an („Kokosmilch“) | Unterschiedliche IDs, gleicher `name_normalisiert`. `sync_push` erkennt den Unique-Konflikt, leitet auf den bestehenden Artikel um und liefert eine **ID-Umleitung** zurück; der Client schreibt lokale Verweise um (Listen-/Vorrats-/Zutateneinträge) und berechnet deterministische IDs neu. Einzige echte Sonderlogik – wird gezielt getestet. Umsetzung: Migration `…_sync_push_redirect.sql` (Antwort `redirects: [{index, from, to}]`, der zuerst angekommene Artikel bleibt unverändert); im Client `buildIdMap`/`rewriteEntry` (`src/sync/logic.ts`) und `applyRedirects` (`src/sync/engine.ts`): lokale Zeilen und Outbox umschreiben, wegen fehlendem Artikel abgelehnte Patches erneut senden, danach alles neu abholen. Tests: pgTAP `sync.test.sql`, Jest `redirect.test.ts` (zwei simulierte Geräte). |
| Abhaken (offline) vs. Löschen (online) | Kauf-Log und Vorrat bleiben in jedem Fall erhalten; welcher Zustand in der Liste sichtbar ist, entscheidet LWW. |
| Spezifikation gleichzeitig ergänzt | Beim Hinzufügen (Liste, Import, Rezept, Plan, Vorrat) steht im Patch `note_append` statt `note`. `sync_push` hängt sie an, wenn der Eintrag auf dem Server offen ist, sonst setzt er sie („1 l“ + „2 l“ → „1 l; 2 l“, nichts doppelt). Regel: `noteAfterAdd` (`src/domain/shopping.ts`) und `resolve_note_append` (SQL). Von Hand geänderte Mengen (`note`) überschreiben weiterhin. |
| Rezeptschritte gleichzeitig bearbeitet | Eigene Zeile je Schritt → nur Konflikt bei exakt demselben Schritt (LWW). |
| Gelöschte Zeile wird anderswo geändert | `deleted_at` bleibt gesetzt, solange niemand es aktiv zurücksetzt („Löschen gewinnt“) – Ausnahme Listeneintrag, der nie gelöscht, sondern nur auf `removed` gesetzt wird. |

Uhrzeiten der Geräte werden **nicht** für Konfliktentscheidungen genutzt (Handyuhren gehen falsch). Maßgeblich ist die Reihenfolge am Server.

### 3.4 Was offline geht

| Funktion | Offline |
|---|---|
| Liste, Vorrat, Rezepte lesen | ✅ |
| Liste & Vorrat ändern, Rezepte bearbeiten | ✅ |
| Haushalt einladen / beitreten | ❌ (braucht Server) |
| KI-Funktionen, Rezept-Import, Fotos hochladen | ❌ (Foto-Uploads werden später in einer Warteschlange nachgereicht) |

## 4. Authentifizierung

- Supabase Auth, Anmeldung per **Google** (ein Tipp, beide haben Google-Konten) oder **E-Mail** als Fallback. Kein Passwort.
  - Die E-Mail enthält einen **6-stelligen Code** und einen **Magic Link**. Der Code funktioniert überall (auch lokal, wo der Link auf `127.0.0.1` zeigt und am Handy nicht aufgeht); der Link ist bequemer, wenn die Mail am Handy geöffnet wird.
  - Magic Link und Google laufen über **PKCE**: Der Rücksprung `kuechenzettel://auth/callback?code=…` trägt nur einen Einmal-Code, den die App mit dem lokal gespeicherten Geheimnis gegen eine Sitzung tauscht (Screen `app/src/app/auth/callback.tsx`). SHA-256 dafür kommt über `expo-crypto` (`app/src/lib/cryptoPolyfill.ts`).
  - Google öffnet sich im System-Browser (Custom Tab, `expo-web-browser`), kein natives Google-SDK. Braucht einen OAuth-Client in der Google Cloud Console und eine https-Adresse – testbar daher erst mit Supabase Cloud.
  - Navigation: `Stack.Protected` im Wurzel-Layout – ohne Sitzung nur Anmeldung und Rücksprung erreichbar, mit Sitzung nur die Tabs.
- Sitzung im `localStorage`-Ersatz von `expo-sqlite`; Supabase-Client erneuert das Token automatisch. Die App startet sofort mit der gespeicherten Sitzung, auch wenn das Token abgelaufen und kein Netz da ist; abgemeldet wird erst bei `SIGNED_OUT`. Solange kein gültiges Token da ist, lässt der Client keine Datenanfragen raus (`fetchSignedIn` in `app/src/lib/supabase.ts`) – mit dem anon-Key kämen wegen RLS leere Antworten.
- Erststart: Nach Login prüft die App, ob ein `household_member`-Eintrag existiert. Wenn nein: Screen `onboarding` mit „Neuen Haushalt anlegen“ oder „Einladungscode eingeben“ (Postgres-Funktionen `create_household()` und `redeem_invitation(code)`). Den Code erzeugt ein Mitglied unter Einstellungen → „Person einladen“ (`create_invitation()`) und teilt ihn über das Android-Teilen-Menü.
  - Der Haushalt (ID, Name) wird je Nutzer zwischengespeichert (`app/src/lib/household.tsx`), damit die App auch ohne Netz direkt in die Tabs startet. Kommt die lokale Datenbank (M1, Schritt 2), wandert das dorthin.
  - Navigation: drei Zustände per `Stack.Protected` – nicht angemeldet → Anmeldung; angemeldet ohne Haushalt → Onboarding; mit Haushalt → Tabs und Einstellungen.
- Ist das Token offline abgelaufen, arbeitet die App lokal weiter; der Sync wartet auf erneuerte Anmeldung.
- Edge Functions: Supabase prüft das JWT vor dem Aufruf (`verify_jwt`), die Funktion zusätzlich über `withSupabase({ auth: 'user' })`. Braucht eine Funktion Daten, liest sie mit dem Client des Nutzers – RLS gilt auch dort. Kein Service-Role-Key nötig (Ausnahme: geplante Jobs).

## 5. Sicherheit

- **RLS auf jeder Tabelle**, Standardmuster:
  ```sql
  alter table item enable row level security;
  create policy "household" on item
    for all using (household_id in (select my_household_ids()))
    with check (household_id in (select my_household_ids()));
  ```
  Für Kindtabellen ohne eigene Spalte (z. B. `recipe_ingredient`) wird `household_id` trotzdem mitgeführt – einfachere Regeln und einfacherer Sync.
- **Automatischer Test**, dass jede Tabelle RLS aktiviert hat und ein Nutzer aus Haushalt B keine Daten aus Haushalt A sieht (pgTAP oder pytest gegen lokale Supabase).
- **Storage**: Buckets `recipe-photos` und `pantry-photos` privat; Regeln erlauben Zugriff nur auf Pfade `<eigene household_id>/…`; Anzeige über signierte URLs.
- **Keys**: In der App nur Supabase-URL und `anon`-Key (öffentlich gedacht, durch RLS geschützt). Gemini-API-Key nur als Supabase-Secret (`supabase secrets set`), lokal in `supabase/functions/.env` (nicht eingecheckt).
- **Schutz der KI-Funktionen**: nur angemeldete Nutzer; Größenlimit für Eingaben (Text ≤ 20 000 Zeichen); später Ratenlimit je Nutzer (z. B. 30 KI-Aufrufe/Tag, in Postgres gezählt); Größenlimit für Fotos (Client verkleinert auf ≤ 1600 px); Ausgabenlimit 5 €/Monat in Google AI Studio (greift mit etwa 10 Minuten Verzögerung).
- **KI-Ergebnisse** werden nie direkt gespeichert: Die Edge Function liefert Vorschläge, die App schreibt erst nach Bestätigung über den normalen Sync-Pfad.
- **Backups**: Free Tier bietet keine verlässlichen eigenen Backups → nächtlicher GitHub-Actions-Job (`.github/workflows/backup.yml`) mit `supabase db dump`, mit age verschlüsselt (nur der öffentliche Schlüssel liegt in GitHub), als Artefakt im – öffentlichen – Repo `kuechenzettel`, 30 Tage aufbewahrt (entschieden). Zusätzlich JSON-Export in der App.

## 6. KI-Funktionen (Edge Functions, ab M3b)

| Funktion | Modell | Ablauf |
|---|---|---|
| `recipe-import` (M3b, umgesetzt) | Flash-Lite | Rezepttext + Artikelnamen des Katalogs → strukturierter Entwurf (Titel, Portionen, Zeit, Zutaten mit Menge und passendem Katalogartikel, Schritte, Notizen) per strukturierter Ausgabe (JSON-Schema). Die App ordnet über den Artikelnamen zu; ohne Treffer wird der Artikel beim Speichern neu angelegt. Mit `kind: 'list'` stattdessen beliebiger Text → Artikel mit Menge für die Einkaufsliste (Vorschau mit Haken in der App). |
| `suggestions` | Flash | Liest Vorrat (MHD-sortiert), Profil, Rezepte, Plan; Prompt mit strukturierter Ausgabe (Tool-Use/JSON-Schema); gibt 3 Vorschläge zurück. |
| `import-url` | Flash-Lite/Flash | Seite laden, schema.org/Recipe-JSON-LD auswerten; nur wenn nicht vorhanden, Text an Gemini. Zutaten auf Katalogartikel mappen. |
| `import-photo` | Flash (Bild) | Foto → strukturiertes Rezept. |
| `pantry-photo` | Flash (Bild) | Foto + Lagerort + aktueller Vorrat → Liste `{item, suggested_status, confidence}`. |
| `category` | Flash-Lite | Optional: Kategorie für neuen Artikel raten (Fallback zur Stichwortliste). |

- Antworten über strukturierte Ausgabe (JSON-Schema) und in der App nochmals geprüft; bei ungültiger Antwort Fehler, die App fällt dann auf die einfache Erkennung zurück.
- Grenzen der Edge Functions (Free Tier): 150 s Laufzeit, 2 s CPU (Warten auf die KI zählt nicht), 256 MB.
- Kostenschätzung: Import mit Gemini 3.5 Flash-Lite (0,30 $/2,50 $ je 1 Mio. Tokens Ein-/Ausgabe) ~0,2–0,3 Cent; Vorschläge/Fotos mit größeren Modellen ~1–3 Cent → bei ~100 Aufrufen/Monat deutlich unter 5 €.
- **Anbieter: Google Gemini** (entschieden 16.12.2026 statt Claude: läuft über das bestehende private Google-Cloud-Projekt, kein weiteres Konto). Tarif: **bezahlt** seit 23.12.2026 (Tier 1, Guthaben per Vorauszahlung, Ausgabenlimit 5 €/Monat). Die Gemini-Bedingungen sehen das für Apps mit Nutzern in der EU vor, und Eingaben werden dort nicht zum Training genutzt. Bis dahin lief der Key unbemerkt im kostenlosen Tarif. Ist das Guthaben aufgebraucht, lehnt Google jede Anfrage mit 402 ab – die App arbeitet dann ohne KI weiter. Anfragen mit `store: false`, damit Google die Antwort nicht aufbewahrt.

## 7. Spätere Bausteine

- **MHD-Benachrichtigung**: *lokal* geplante Benachrichtigungen (`expo-notifications`), neu berechnet nach jedem Sync – kein Server nötig.
- **„Liste geändert“-Push**: Expo Push Service; Auslöser per Supabase Database Webhook → kleine Edge Function; Push-Tokens in Tabelle `device`.
- **Widget**: `react-native-android-widget` (Expo-Config-Plugin); liest aus derselben SQLite-Datei; Abhaken im Widget schreibt in die Outbox.
- **Barcode**: `expo-camera` Barcode-Scanner; Fallback-Lookup Open Food Facts.
- **Share-Intent** (Rezept-Link aus Browser, Kassenbon-PDF aus der Kaufland-App teilen): `expo-share-intent`. Entgegen nimmt Geteiltes eine unsichtbare `ShareActivity` (Config-Plugin `app/plugins/withShareActivity.js`), die es an die MainActivity weiterreicht. Ohne sie läuft die Oberfläche doppelt, wenn die andere App uns mit `startActivityForResult` startet (leerer Bildschirm oder Absturz).

## 8. Build, Verteilung, Betrieb

- **EAS Build** (Free Tier) erzeugt APKs; Verteilung per Link/Installation auf beiden Geräten. Alternative: interner Test-Track in der Play Console (einmalig 25 $).
- **EAS Update** für JS-Änderungen ohne neue Installation – der Normalfall bei kleinen Fixes.
- **Umgebungen**: lokal (Supabase CLI in Docker) und produktiv. Keine Staging-Umgebung – bei zwei Nutzern nicht wirtschaftlich; stattdessen Migrationen lokal testen.
- **Supabase Free Tier pausiert Projekte nach 7 Tagen Inaktivität** – bei täglicher Nutzung kein Thema, sonst hält der nächtliche Backup-Job das Projekt aktiv.
- **Monitoring**: Stürzt beim Zeichnen etwas ab, zeigt die App eine Fehlerseite mit „Neu laden“ (`src/ui/CrashScreen.tsx`, `ErrorBoundary` im Wurzel-Layout). Sentry für Absturzberichte ist nicht eingebunden (bei Bedarf später); Supabase-Logs für die Edge Functions.
