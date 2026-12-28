# Architektur – Küchenzettel

> Stand: 27.12.2026, beschreibt die laufende App (MVP, Essensplanung, KI, MHD-Erinnerung). Noch nicht Gebautes steht in Abschnitt 7. Leitlinie: so wenig bewegliche Teile wie möglich, Offline zuerst für Liste und Vorrat, Server als sicherer Speicher, KI nur über Supabase Edge Functions (KI-Key nie in der App).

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
        API["Edge Functions<br/>(nur KI-Funktionen)"]
    end


    Gemini["Google Gemini API"]

    Sync -- "RPC sync_push / select (HTTPS)" --> PG
    RT -- "Änderungs-Events (WebSocket)" --> Sync
    UI -- "Login" --> Auth
    UI -- "KI-Anfragen + JWT" --> API
    API -- "JWT prüfen" --> Auth
    API --> Gemini
```

### Komponenten

| Komponente | Technik | Aufgabe |
|---|---|---|
| App | Expo SDK (aktuell), TypeScript, Expo Router, React Native Paper (Material 3) | UI, Fachlogik, lokale Datenhaltung, Sync |
| Lokale DB | `expo-sqlite` + Drizzle ORM | Vollständige Kopie der Haushaltsdaten; UI liest *nur* lokal (reaktiv per `useLiveQuery` bzw. `useLiveRows` bei mehreren Tabellen) |
| Sync-Engine | eigener, kleiner TS-Code (~700 Zeilen, getestet auf echtem SQLite) | Outbox hochladen, Änderungen abholen, Realtime-Hinweise verarbeiten |
| Supabase | Postgres, Auth, Realtime | Quelle der Wahrheit, Zugriffsschutz per RLS |
| KI-Funktionen | Supabase Edge Functions (Deno, TypeScript), `@google/genai`, in `supabase/functions/` | KI: Import von Rezepten und Listen, Kassenbon-Namen, Rezeptvorschläge. Alles optional. |
| Google Gemini API | Flash-Lite (Import aus Text und Bild), größere Flash-Modelle (Vorschläge, Kassenbon); über das private Google-Cloud-Projekt mit Abrechnung (Vorauszahlung) | Nur aus den Edge Functions aufgerufen |

**Wichtig:** Liste, Vorrat und Rezepte brauchen keinen Server-Code; die App spricht direkt mit Supabase. Edge Functions kommen nur für KI dazu (entschieden 16.12.2026 statt eines eigenen FastAPI-Backends auf Cloud Run – keine zweite Plattform, Anmeldung und Secrets bei Supabase). Fällt die KI aus, funktioniert alles andere weiter.

### React-Native-Konzepte kurz erklärt

- **Expo** ist ein Framework und Werkzeugkasten um React Native: Native Module (SQLite, Benachrichtigungen) ohne eigenen Java/Kotlin-Code, Builds in der Cloud (EAS), Updates „over the air“ (JS-Bundle neu laden ohne neues APK).
- **Development Build** statt „Expo Go“: Wir brauchen native Module, die Expo Go nicht enthält (z. B. für „Teilen“ aus anderen Apps), daher bauen wir einmal eine eigene Entwickler-App, in die dann Code-Änderungen live geladen werden.
- **Expo Router**: Navigation über Dateistruktur (`src/app/(tabs)/pantry.tsx` ⇒ Tab „Vorrat“), ähnlich wie Routen in FastAPI.
- **Hooks** (`useLiveQuery`, `useState`): Funktionen, mit denen eine Komponente Daten abonniert; ändert sich die lokale DB, rendert die Komponente neu.

## 2. Schichten in der App

```
app/src/
  domain/   # reine Funktionen: Geschäftsregeln, Normalisierung, Parser „Milch 2 l“
  lib/      # Supabase-Client, Anmeldung, Haushalt, KI-Aufrufe, Benachrichtigungen, Texte (de.ts)
  db/       # Drizzle-Schema (lokal), Migrationen, Outbox, Lese-Hooks und Schreibfunktionen
  sync/     # Push, Pull, Realtime, Konfliktregeln
  ui/       # wiederverwendbare Komponenten, Theme
  app/      # Screens (Expo Router) und Wurzel-Layout
  testing/  # Helfer für Tests (SQLite in Node, simulierter Server)
```

**Reihenfolge:** `domain` ← `lib` ← `db` ← `sync` ← `ui` ← `app`. Jede Schicht darf nur die davor benutzen; `domain` also nichts aus der App, `lib` weder Datenbank noch Oberfläche. ESLint prüft das (`layerRules` in `app/eslint.config.js`). Was mehrere Schichten verbindet, geschieht im Wurzel-Layout (`HouseholdTasks`: Startdaten einspielen, den Vorrat an die MHD-Erinnerung geben).

**Lokale Datenbank:**
- Schema in `src/db/schema.ts` – dieselben Tabellen- und Spaltennamen wie in Postgres, damit Patches 1:1 passen. SQLite kennt weniger Typen: uuid/Zeitstempel/Datum als Text (ISO), boolean als 0/1, `recipe.tags` als JSON-Text.
- Migrationen erzeugt `drizzle-kit` (`npm run db:generate`); ein kleines Skript bündelt die SQL-Dateien in `src/db/migrations/migrations.ts`, damit Metro sie ohne Babel-/Metro-Sonderkonfiguration lädt. `src/db/DatabaseGate.tsx` spielt sie beim Start ein, solange bleibt der Startbildschirm.
- Schreiben geht über `insertWithOutbox()` und `updateWithOutbox()` (`src/db/outbox.ts`): Zeilen anlegen bzw. ändern und je Zeile einen Patch (Spaltennamen wie in Postgres, ohne die vom Server gesetzten `updated_at`/`updated_by`) in die Tabelle `outbox` – in einer Transaktion.
- Startdaten (`src/db/startdata.json`, Story A3): 12 Kategorien, 4 Lagerorte, ~150 Artikel. Eingespielt nur auf dem Gerät, das den Haushalt anlegt – wer beitritt, bekommt den Katalog per Sync, sonst würden die Startdaten Änderungen der anderen Person überschreiben. IDs sind deterministisch (`seedId()`), ein Merker in localStorage (`src/lib/seedPending.ts`) holt ein abgebrochenes Einspielen beim nächsten Start nach.

Jede Nutzeraktion ist **Regeln aus `domain/` + eine lokale Transaktion in `db/`**: Sie ändert lokale Tabellen und schreibt dieselben Änderungen als Patches in die Outbox. Beispiel „Abhaken“: Listeneintrag ändern, Kauf anlegen, Vorrat auf `available` – drei Patches in einer SQLite-Transaktion.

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
- `sync_push` spielt jeden Patch in einem eigenen Teilschritt ein (erst `update` der übergebenen Spalten, sonst `insert`) und meldet abgelehnte Patches einzeln mit Index und Fehlercode zurück. Abgelehnte bleiben mit Fehlertext (`outbox.error`) stehen und werden nicht erneut gesendet; die Einstellungen zeigen ihre Anzahl. Netzfehler lassen die Outbox unverändert. Vorübergehende Serverfehler (Deadlock, Sperre, Überlast, Verbindung) brechen den ganzen Aufruf ab: Es wird nichts übernommen, und das Gerät sendet dieselben Patches in derselben Reihenfolge noch einmal.
- Jeder Outbox-Eintrag gehört zu einem Haushalt (`outbox.household_id`). Gesendet wird nur, was zum angemeldeten Haushalt gehört; nach dem Abmelden bleiben offene Änderungen auf dem Gerät liegen (der Dialog weist darauf hin).
- Auslöser (`src/sync/SyncProvider.tsx`): App-Start, Vordergrund, Netz-Rückkehr (`@react-native-community/netinfo`), Realtime-Hinweis, neue Outbox-Einträge (entprellt 500 ms), 60-s-Takt und Wischen nach unten. Ohne Netz laufen keine automatischen Versuche; nach Fehlern Backoff 2 s, 4 s … höchstens 5 min.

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
| Rezept oder Liste aus Text, Kassenbon abgleichen | ✅ einfache Erkennung ohne KI |
| KI-Funktionen, Rezept aus Link, Import aus Bild | ❌ |

## 4. Authentifizierung

- Supabase Auth, Anmeldung per **Google** (ein Tipp, beide haben Google-Konten) oder **E-Mail** als Fallback. Kein Passwort.
  - Die E-Mail enthält einen **6-stelligen Code** und einen **Magic Link**. Der Code funktioniert überall (auch lokal, wo der Link auf `127.0.0.1` zeigt und am Handy nicht aufgeht); der Link ist bequemer, wenn die Mail am Handy geöffnet wird.
  - Magic Link und Google laufen über **PKCE**: Der Rücksprung `kuechenzettel://auth/callback?code=…` trägt nur einen Einmal-Code, den die App mit dem lokal gespeicherten Geheimnis gegen eine Sitzung tauscht (Screen `app/src/app/auth/callback.tsx`). SHA-256 dafür kommt über `expo-crypto` (`app/src/lib/cryptoPolyfill.ts`).
  - Google öffnet sich im System-Browser (Custom Tab, `expo-web-browser`), kein natives Google-SDK. Braucht einen OAuth-Client in der Google Cloud Console und eine https-Adresse – testbar daher nur mit Supabase Cloud.
  - Navigation: `Stack.Protected` im Wurzel-Layout – ohne Sitzung nur Anmeldung und Rücksprung erreichbar, mit Sitzung nur die Tabs.
- Sitzung im `localStorage`-Ersatz von `expo-sqlite`; Supabase-Client erneuert das Token automatisch. Die App startet sofort mit der gespeicherten Sitzung, auch wenn das Token abgelaufen und kein Netz da ist; abgemeldet wird erst bei `SIGNED_OUT`. Solange kein gültiges Token da ist, lässt der Client keine Datenanfragen raus (`fetchSignedIn` in `app/src/lib/supabase.ts`) – mit dem anon-Key kämen wegen RLS leere Antworten.
- Erststart: Nach Login prüft die App, ob ein `household_member`-Eintrag existiert. Wenn nein: Screen `onboarding` mit „Neuen Haushalt anlegen“ oder „Einladungscode eingeben“ (Postgres-Funktionen `create_household()` und `redeem_invitation(code)`). Den Code erzeugt ein Mitglied unter Einstellungen → „Person einladen“ (`create_invitation()`) und teilt ihn über das Android-Teilen-Menü.
  - Der Haushalt (ID, Name) wird je Nutzer zwischengespeichert (`app/src/lib/household.tsx`), damit die App auch ohne Netz direkt in die Tabs startet.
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
- **Automatischer Test**, dass jede Tabelle RLS aktiviert hat und ein Nutzer aus Haushalt B keine Daten aus Haushalt A sieht (pgTAP gegen die lokale Supabase, `supabase/tests/database/`).
- **Keys**: In der App nur Supabase-URL und `anon`-Key (öffentlich gedacht, durch RLS geschützt). Gemini-API-Key nur als Supabase-Secret (`supabase secrets set`), lokal in `supabase/functions/.env` (nicht eingecheckt).
- **Schutz der KI-Funktionen**: nur angemeldete Nutzer; Größenlimits für Eingaben (Text ≤ 20 000 Zeichen, Kassenbon ≤ 4 000, Bilder ≤ 6 Mio. Zeichen Base64 ≈ 4,5 MB) und für Ausgabe-Tokens; Ausgabenlimit 5 €/Monat in Google AI Studio (greift mit etwa 10 Minuten Verzögerung). Ein Limit je Nutzer gibt es nicht – dafür muss die Registrierung in der Cloud ausgeschaltet bleiben (lokal ist sie an, daher kein `supabase config push`).
- **KI-Ergebnisse** werden nie direkt gespeichert: Die Edge Function liefert Vorschläge, die App schreibt erst nach Bestätigung über den normalen Sync-Pfad.
- **Backups**: Free Tier bietet keine verlässlichen eigenen Backups → nächtlicher GitHub-Actions-Job (`.github/workflows/backup.yml`) mit `supabase db dump`, mit age verschlüsselt (nur der öffentliche Schlüssel liegt in GitHub), als Artefakt im – öffentlichen – Repo `kuechenzettel`, 30 Tage aufbewahrt. Einen Export in der App gibt es nicht.

## 6. KI-Funktionen (Edge Functions, ab M3b)

| Funktion | Modell | Ablauf |
|---|---|---|
| `recipe-import`, `kind: 'recipe'` | Flash-Lite | Rezepttext oder Bild (Screenshot) + Artikelnamen des Katalogs → strukturierter Entwurf (Titel, Portionen, Zeit, Zutaten mit Menge und passendem Katalogartikel, Schritte, Notizen). Die App ordnet über den Artikelnamen zu; ohne Treffer wird der Artikel beim Speichern neu angelegt. |
| `recipe-import`, `kind: 'list'` | Flash-Lite | Beliebiger Text oder Bild → Artikel mit Menge für die Einkaufsliste (Vorschau mit Haken in der App). |
| `recipe-import`, `kind: 'receipt'` | Flash | Nur die Produktnamen vom Kassenbon, die die App nicht selbst zuordnen kann → Artikel des Katalogs. Preise gehen nicht an die KI (sie stehen nur in der eigenen Datenbank); Markt und Zahlungsdaten bleiben auf dem Handy. |
| `recipe-suggest` | Flash, bei Überlastung Flash-Lite | „Was koche ich?“: liest Vorrat (frühestes MHD zuerst) und Haushaltsprofil mit dem Zugang des Nutzers, dazu ein optionaler Wunsch → drei Vorschläge mit Begründung. |

**Ohne Edge Function:** Der Import aus einem Link ruft die Seite direkt vom Handy ab (`src/lib/recipeLink.ts`) und liest die Rezeptdaten im schema.org-Format (`src/domain/recipeLink.ts`). Nur wenn das nicht reicht (keine solchen Daten, fremde Sprache), geht der Text an `recipe-import`. Kategorien für neue Artikel rät eine Stichwortliste in der App (`src/domain/categoryGuess.ts`).

- Antworten über strukturierte Ausgabe (JSON-Schema) und in der App nochmals geprüft; bei ungültiger Antwort Fehler, die App fällt dann auf die einfache Erkennung zurück.
- Grenzen der Edge Functions (Free Tier): 150 s Laufzeit, 2 s CPU (Warten auf die KI zählt nicht), 256 MB.
- Kostenschätzung: Import mit Gemini 3.5 Flash-Lite (0,30 $/2,50 $ je 1 Mio. Tokens Ein-/Ausgabe) ~0,2–0,3 Cent; Vorschläge/Fotos mit größeren Modellen ~1–3 Cent → bei ~100 Aufrufen/Monat deutlich unter 5 €.
- **Anbieter: Google Gemini** (entschieden 16.12.2026 statt Claude: läuft über das bestehende private Google-Cloud-Projekt, kein weiteres Konto). Tarif: **bezahlt** seit 23.12.2026 (Tier 1, Guthaben per Vorauszahlung, Ausgabenlimit 5 €/Monat). Die Gemini-Bedingungen sehen das für Apps mit Nutzern in der EU vor, und Eingaben werden dort nicht zum Training genutzt. Bis dahin lief der Key unbemerkt im kostenlosen Tarif. Ist das Guthaben aufgebraucht, lehnt Google jede Anfrage mit 402 ab – die App arbeitet dann ohne KI weiter. Anfragen mit `store: false`, damit Google die Antwort nicht aufbewahrt.

## 7. Weitere Bausteine

**Umgesetzt**

- **MHD-Benachrichtigung**: *lokal* geplante Benachrichtigungen (`expo-notifications`), neu berechnet bei jeder Änderung am Vorrat (auch durch den Abgleich) und beim Öffnen der App – kein Server nötig (`src/lib/expiryNotifications.ts`).
- **Share-Intent** (Rezept-Link aus Browser, Kassenbon-PDF aus der Kaufland-App teilen): `expo-share-intent`. Entgegen nimmt Geteiltes eine unsichtbare `ShareActivity` (Config-Plugin `app/plugins/withShareActivity.js`), die es an die MainActivity weiterreicht. Ohne sie läuft die Oberfläche doppelt, wenn die andere App uns mit `startActivityForResult` startet (leerer Bildschirm oder Absturz).

**Geplant**

- **„Liste geändert“-Push**: Expo Push Service; Auslöser per Supabase Database Webhook → kleine Edge Function; Push-Tokens in einer neuen Tabelle `device`.
- **Widget**: `react-native-android-widget` (Expo-Config-Plugin); liest aus derselben SQLite-Datei; Abhaken im Widget schreibt in die Outbox.
- **Barcode**: `expo-camera` Barcode-Scanner; Fallback-Lookup Open Food Facts.
- **Rezeptbilder**: Supabase Storage mit einem privaten Bucket je Haushalt und RLS (Roadmap V3). Bisher speichert die App keine Bilder; die Spalte `recipe.photo_path` ist unbenutzt.
- **Import aus Foto, Vorrat und Kassenbon per Foto**: siehe `roadmap.md`.

## 8. Build, Verteilung, Betrieb

- **EAS Build** (Free Tier) erzeugt APKs; Verteilung per Link/Installation auf beiden Geräten.
- **EAS Update** für JS-Änderungen ohne neue Installation – der Normalfall. Ein Update erreicht nur Builds mit gleichem nativem Stand (`runtimeVersion` nach Richtlinie `fingerprint`).
- **Umgebungen**: lokal (Supabase CLI in Docker) und produktiv. Keine Staging-Umgebung – bei zwei Nutzern nicht wirtschaftlich; stattdessen Migrationen lokal testen.
- **Supabase Free Tier pausiert Projekte nach 7 Tagen Inaktivität** – bei täglicher Nutzung kein Thema, außerdem greift der nächtliche Backup-Job darauf zu.
- **Monitoring**: Stürzt beim Zeichnen etwas ab, zeigt die App eine Fehlerseite mit „Neu laden“ (`src/ui/CrashScreen.tsx`, `ErrorBoundary` im Wurzel-Layout). Sentry für Absturzberichte ist nicht eingebunden (bei Bedarf später); Supabase-Logs für die Edge Functions.
