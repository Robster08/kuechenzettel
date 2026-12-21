# Küchenzettel

Private Android-App für unseren Haushalt: gemeinsame **Einkaufsliste**, **Vorrat** (da / knapp / leer, MHD) und **Rezepte** – Ersatz für Bring.

| Ordner | Inhalt |
|---|---|
| [`app/`](app) | Expo / React Native (TypeScript), Expo Router, React Native Paper, SQLite (Drizzle) |
| [`supabase/`](supabase) | Supabase-Konfiguration, SQL-Migrationen, Datenbank-Tests (pgTAP), Edge Functions für KI (`functions/`) |
| [`docs/`](docs) | Produktkonzept: Anforderungen, Datenmodell, Architektur, UX, Roadmap |

Projektkonventionen für die Arbeit mit Claude Code: [`CLAUDE.md`](CLAUDE.md).

---

## Lokales Setup (Windows)

### Schnellstart mit dem Bootstrap-Skript

Auf einem neuen Rechner nur Git installieren (`winget install --id Git.Git -e`), dann:

```powershell
git clone https://github.com/Robster08/kuechenzettel.git $env:USERPROFILE\code\kuechenzettel
powershell -ExecutionPolicy Bypass -File $env:USERPROFILE\code\kuechenzettel\scripts\bootstrap.ps1
```

[`scripts/bootstrap.ps1`](scripts/bootstrap.ps1) installiert fehlende Werkzeuge per winget (Git, Node.js, gitleaks, age, GitHub CLI), setzt die anonyme GitHub-Commit-Adresse, installiert alle Abhängigkeiten, legt `app/.env.local` an und prüft den Docker-Zugriff. Mit `-StartSupabase` startet es zusätzlich die lokale Supabase, trägt den anon-Key ein und führt die Datenbank-Tests aus. Es kann jederzeit erneut laufen und listet am Ende auf, was noch von Hand zu tun ist – das sind vor allem **Docker Desktop** und **Android Studio** (Anleitung unten), weil beide Admin-Rechte, Neustart und Einrichtungsassistenten brauchen.

Die folgenden Abschnitte beschreiben die einzelnen Schritte zum Nachlesen oder Selbermachen.

### 1. Werkzeuge installieren (einmalig)

| Werkzeug | Wofür | Installation |
|---|---|---|
| Node.js 24 + npm | App, Supabase CLI (über `npx`) | <https://nodejs.org> (LTS) |
| Git | Versionsverwaltung | <https://git-scm.com> |
| **Docker Desktop** | lokale Supabase (Postgres, Auth, Realtime, Storage als Container) | siehe unten |
| **Android Studio** | Android-SDK, `adb`, Emulator | siehe unten |

**Docker Desktop**

1. Installer von <https://www.docker.com/products/docker-desktop/> herunterladen (Windows, AMD64).
2. Bei der Installation **„Use WSL 2 instead of Hyper-V“** angehakt lassen. Admin-Rechte nötig, danach Neustart.
3. Docker Desktop starten, Nutzungsbedingungen bestätigen (für private Nutzung kostenlos). Ein Konto ist nicht nötig.
4. Test in PowerShell: `docker run hello-world` → „Hello from Docker!“.
5. Empfehlung: In den Einstellungen unter *Resources* mindestens 4 GB RAM zuweisen.

**Android Studio (für Emulator und Builds auf dem Rechner)**

1. Von <https://developer.android.com/studio> installieren, beim ersten Start den Standard-Setup-Assistenten durchlaufen (installiert SDK, Platform-Tools, Emulator).
2. Umgebungsvariablen setzen (PowerShell, danach Terminal neu öffnen):
   ```powershell
   setx ANDROID_HOME "$env:LOCALAPPDATA\Android\Sdk"
   setx JAVA_HOME "C:\Program Files\Android\Android Studio\jbr"
   ```
   Für den Pfad `%LOCALAPPDATA%\Android\Sdk\platform-tools` einen Eintrag in der Benutzer-Variable `Path` ergänzen (Systemsteuerung → Umgebungsvariablen), damit `adb` gefunden wird.
   Hinweis: Für `JAVA_HOME` immer das mitgelieferte `jbr` von Android Studio verwenden (aktuell JDK 25, funktioniert mit dem Gradle des Projekts); ein separat installiertes JDK 20 passt nicht.
3. Emulator anlegen: *Device Manager* → *Create Virtual Device* → z. B. Pixel 8, aktuelles Android-Image. (Der Setup-Assistent legt meist schon ein Gerät an.)
4. **Lange Pfade für den C++-Teil des Builds** (einmalig, sonst bricht `npx expo run:android` mit `ninja: error: mkdir(…): No such file or directory` ab – die Build-Ordner von z. B. `react-native-reanimated` werden über 260 Zeichen lang):
   - Windows: lange Pfade erlauben, in einer **Admin-PowerShell**:
     ```powershell
     Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled -Value 1 -Type DWord
     ```
   - Das `ninja` im Android-SDK (`%LOCALAPPDATA%\Android\Sdk\cmake\3.22.1\bin\ninja.exe`, Version 1.10) kann trotzdem keine langen Pfade. Durch ninja ≥ 1.12 ersetzen (`winget install Ninja-build.Ninja`, dann die neue `ninja.exe` dorthin kopieren, das Original vorher als `ninja.exe.orig` sichern). Das Bootstrap-Skript prüft beides und erledigt den ninja-Tausch auf Nachfrage. Nach einer Neuinstallation von CMake über den SDK-Manager ist der Tausch wieder nötig.

**Echtes Handy**

1. *Einstellungen → Über das Telefon* → 7× auf *Build-Nummer* tippen → Entwickleroptionen sind aktiv.
2. *Entwickleroptionen → USB-Debugging* einschalten, Handy per USB verbinden, Rechner zulassen.
3. Test: `adb devices` listet das Gerät. (Alternativ *Kabelloses Debugging* mit `adb pair`.)

### 2. Abhängigkeiten installieren

```powershell
cd app; npm install; cd ..
```

### 3. Lokale Supabase starten

```powershell
npx supabase start
```

Beim ersten Start werden die Docker-Images geladen (einige Minuten). Danach zeigt der Befehl u. a. **API URL**, **anon key** und **Studio URL** (Datenbank-Oberfläche im Browser, <http://127.0.0.1:54323>). Die Migrationen aus `supabase/migrations/` werden automatisch eingespielt.

Nützlich:

```powershell
npx supabase status        # URLs und Keys erneut anzeigen
npx supabase db reset      # Datenbank leeren und alle Migrationen neu einspielen
npx supabase test db       # RLS-Tests ausführen
npx supabase stop          # Container anhalten
```

### 4. App konfigurieren und starten

```powershell
cd app
copy .env.example .env.local
```

In `.env.local` den **anon key** aus `npx supabase status` eintragen. Die URL hängt vom Gerät ab:

- Emulator: `http://10.0.2.2:54321` (so erreicht der Emulator den Rechner)
- Echtes Handy im selben WLAN: `http://<IP des Rechners>:54321` (IP über `ipconfig`, ggf. Windows-Firewall für Port 54321 freigeben)
- Einfacher, solange Handy bzw. Emulator per USB/adb verbunden sind: `http://127.0.0.1:54321` und einmal pro Verbindung `adb reverse tcp:54321 tcp:54321` – das leitet den Port über das Kabel zum Rechner. Funktioniert für Handy und Emulator gleichermaßen, geht aber nach Ausstecken oder Neustart verloren.

Die App braucht einen **Development Build** (eigene Entwickler-App statt „Expo Go“, weil wir native Module wie SQLite nutzen):

```powershell
npx expo run:android
```

Das baut die App einmalig (dauert beim ersten Mal 10–20 Minuten), installiert sie auf dem laufenden Emulator bzw. dem verbundenen Handy und startet den Entwicklungsserver. Danach reicht `npm start`; Code-Änderungen erscheinen sofort in der App. Ein neuer Build ist nur nötig, wenn native Pakete hinzukommen.

**Ab Android 17:** Beim ersten Start fragt das System „Allow Küchenzettel to find, connect to … nearby devices?“. Das ist die Berechtigung für das lokale Netz – mit **Allow** bestätigen. Sonst darf die App den Entwicklungsserver auf dem Rechner nicht erreichen und zeigt „Unable to load script“. Falls versehentlich abgelehnt: *Einstellungen → Apps → Küchenzettel → Berechtigungen → Geräte in der Nähe* erlauben und die App neu starten.

**Anmelden (lokal):** In der App eine beliebige Test-Adresse eingeben (z. B. `person1@test.local`) und „Anmeldecode senden“ tippen. Die Mail landet nicht im echten Postfach, sondern in **Mailpit**: <http://127.0.0.1:54324>. Den 6-stelligen Code in der App eingeben. Der Link in der Mail funktioniert lokal nicht (er zeigt auf `127.0.0.1`). Google ist lokal ausgegraut – das geht erst mit Supabase Cloud (siehe Deployment).

**Haushalt (lokal):** Nach der ersten Anmeldung „Haushalt anlegen“ tippen. Dabei landen die Startdaten in der lokalen Datenbank – in den Einstellungen (Zahnrad) steht dann „156 Artikel · 12 Kategorien · 4 Lagerorte“. Zum Beitreten einer zweiten Person: Zahnrad oben rechts → „Person einladen“, Code notieren, abmelden, mit einer anderen Test-Adresse (z. B. `person2@test.local`) anmelden und den Code unter „Einem Haushalt beitreten“ eingeben. Abmelden ebenfalls in den Einstellungen. Die beigetretene Person bekommt Katalog und Liste per Abgleich (beim Start, beim Wischen nach unten in der Liste); der Stand der Übertragung steht in den Einstellungen unter „Abgleich“. Neue Migrationen einspielen: `npx supabase migration up`. Zurücksetzen der lokalen Datenbank: `npx supabase db reset` – danach auf den Testgeräten die App-Daten löschen, sonst passen Geräte und Server nicht mehr zusammen.

### 5. KI-Funktionen lokal (Edge Functions)

Der Rezept-Import mit KI („Aus Text einfügen“) läuft über die Edge Function [`recipe-import`](supabase/functions/recipe-import). Sie nutzt Google Gemini über das private Google-Cloud-Projekt `kuechenzettel` (dasselbe wie für die Google-Anmeldung). Lokal braucht sie einen Gemini-API-Key:

1. In der [Google Cloud Console](https://console.cloud.google.com) für das Projekt `kuechenzettel` die Abrechnung aktivieren (*Abrechnung* → Rechnungskonto verknüpfen). Pflicht: Apps für Nutzer in der EU dürfen laut Gemini-Bedingungen nur die kostenpflichtige Stufe nutzen; dafür werden die Texte dort nicht zum Training verwendet. Unter *Abrechnung → Budgets & Benachrichtigungen* ein Budget mit Warnung anlegen (z. B. 5 €) – Google warnt nur, es deckelt nicht hart.
   In [Google AI Studio](https://aistudio.google.com) unter *API Keys* einen Schlüssel für das Projekt `kuechenzettel` erzeugen.
2. `supabase/functions/.env.example` nach `supabase/functions/.env` kopieren (macht `bootstrap.ps1`) und den Schlüssel bei `GEMINI_API_KEY=` eintragen. Die Datei ist per `.gitignore` ausgeschlossen – nie einchecken.
3. Bei laufender Supabase im Hauptordner starten:

```powershell
npx supabase functions serve
```

Die App ruft die Funktion dann automatisch auf. Ohne Schlüssel oder ohne laufende Funktion fällt „Aus Text einfügen“ auf die einfache Erkennung ohne KI zurück (Hinweis im Formular).

### 6. Prüfen (wie in der CI)

```powershell
cd app; npm run check                                    # ESLint, Prettier, TypeScript, Jest
cd app; npm run db:generate                              # nur nach Änderungen am lokalen DB-Schema
npx supabase test db                                     # aus dem Hauptordner, Supabase muss laufen
```

---

## Deployment

### Supabase (Cloud)

1. Konto auf <https://supabase.com> anlegen, neues Projekt **kuechenzettel** in Region **Frankfurt (eu-central-1)** erstellen (Free Tier). Datenbank-Passwort im Passwortmanager ablegen.
2. Lokal verknüpfen und Migrationen einspielen:
   ```powershell
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push --remote
   ```
3. *Authentication → URL Configuration*: `kuechenzettel://**` als Redirect-URL eintragen. *Sign In / Providers*: „Confirm email“ aus; im Provider *Email* „Email OTP length“ auf **6** (Cloud-Vorgabe ist 8, die App erwartet 6 Stellen).
4. *Authentication → Emails → Templates*: Für **Confirm signup** und **Magic Link** Betreff und Text aus `supabase/templates/confirmation.html` bzw. `magic_link.html` übernehmen (enthalten Code und Link). Hinweis: Der eingebaute Mailversand der Cloud schickt nur an Mitglieder des Supabase-Teams und nur wenige Mails pro Stunde – für den Alltag eigenen SMTP-Versand eintragen (*Authentication → Emails → SMTP Settings*).
5. **Google-Anmeldung:**
   - In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt anlegen (kostenlos, ohne Abrechnung), *APIs & Dienste → OAuth-Zustimmungsbildschirm* einrichten (Typ „Extern“, beide Google-Konten als Testnutzer).
   - *Anmeldedaten → OAuth-Client-ID erstellen* → Typ **Webanwendung**, autorisierte Weiterleitungs-URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
   - Client-ID und Clientschlüssel in Supabase unter *Authentication → Sign In / Providers → Google* eintragen und aktivieren. Der Schlüssel gehört nur dorthin, nie ins Repo.
   - Die App merkt das von selbst: Der Google-Knopf ist aktiv, sobald Supabase Google meldet.
6. Projekt-URL und anon key (*Project Settings → API*) werden als EAS-Umgebungsvariablen hinterlegt (nächster Abschnitt).

### App (EAS)

1. Konto auf <https://expo.dev> anlegen, dann:
   ```powershell
   cd app
   npx eas-cli@latest login
   npx eas-cli@latest init                      # verknüpft das Projekt, trägt projectId in app.json ein
   npx eas-cli@latest update:configure          # trägt die Update-Adresse (updates.url) in app.json ein
   npx eas-cli@latest env:set production --name EXPO_PUBLIC_SUPABASE_URL --value <url> --visibility plaintext
   npx eas-cli@latest env:set production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon key> --visibility plaintext
   ```
2. APK bauen (in der Expo-Cloud, Free Tier):
   ```powershell
   npx eas-cli@latest build --platform android --profile production
   ```
   Am Ende gibt es einen Link/QR-Code zum APK. Auf beiden Handys öffnen und installieren („Installation aus unbekannten Quellen“ für den Browser einmalig erlauben).
   Ist auf dem Handy noch die Entwickler-App installiert, diese vorher deinstallieren: gleicher Paketname, andere Signatur – Android verweigert sonst die Installation.
3. Kleine Änderungen ohne neue Installation (nur JavaScript/TypeScript) per Over-the-Air-Update:
   ```powershell
   npx eas-cli@latest update --channel production --environment production --platform android --message "Kurze Beschreibung"
   ```
   Die App lädt ein Update beim Start im Hintergrund und nutzt es ab dem nächsten Start. Welche Updates zu welchem APK passen, bestimmt `runtimeVersion` (Richtlinie `fingerprint` in `app.json`): Ändert sich nativer Code (neues Paket mit nativem Teil, Plugin, Expo-SDK), passt ein Update nicht mehr – dann ist ein neuer Build nötig.

Profile in [`app/eas.json`](app/eas.json): `development` (Entwickler-App), `preview` (Test-APK), `production` (Alltags-APK).

### Backup

Jede Nacht sichert der Workflow [`backup.yml`](.github/workflows/backup.yml) die Produktionsdatenbank: `supabase db dump` in drei Teilen (`roles.sql`, `schema.sql`, `data.sql`, Daten inklusive Konten aus `auth`), gepackt und mit [age](https://age-encryption.org) verschlüsselt, als Artefakt des Workflow-Laufs (30 Tage aufbewahrt). Das Repo ist öffentlich – deshalb liegt in GitHub nur der **öffentliche** Schlüssel; den privaten hat nur ihr.

Einrichten (einmalig):
1. Schlüsselpaar erzeugen (age kommt per `scripts/bootstrap.ps1`), die Datei **nicht** ins Repo legen und zusätzlich im Passwortmanager sichern:
   ```powershell
   & "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\FiloSottile.age_Microsoft.Winget.Source_8wekyb3d8bbwe\age\age-keygen.exe" -o "$env:USERPROFILE\Documents\kuechenzettel-backup.agekey"
   ```
   Die Ausgabe `Public key: age1…` ist der öffentliche Schlüssel.
2. GitHub → *Settings → Secrets and variables → Actions*:
   - *Variables*: `BACKUP_AGE_RECIPIENT` = öffentlicher Schlüssel (`age1…`).
   - *Secrets*: `SUPABASE_DB_URL` = Verbindungs-URL aus dem Supabase-Dashboard (*Connect → Session pooler*, IPv4), mit eingesetztem Datenbank-Passwort.
3. *Actions → Backup → Run workflow* einmal von Hand starten und prüfen, dass ein Artefakt entsteht.

Hinweise: GitHub schickt bei einem fehlgeschlagenen Lauf eine Mail. Zeitgesteuerte Workflows werden in öffentlichen Repos nach 60 Tagen ohne Commit pausiert – dann unter *Actions → Backup* wieder einschalten.

Wiederherstellen:
1. Artefakt beim gewünschten Lauf herunterladen und entpacken (`kuechenzettel-JJJJ-MM-TT.tar.gz.age`).
2. Entschlüsseln und auspacken:
   ```powershell
   age -d -i "$env:USERPROFILE\Documents\kuechenzettel-backup.agekey" -o backup.tar.gz kuechenzettel-JJJJ-MM-TT.tar.gz.age
   tar -xzf backup.tar.gz
   ```
3. In ein **neues, leeres** Supabase-Projekt einspielen (Supabase-Anleitung „Backup and Restore using the CLI“), `psql` aus einer PostgreSQL-Installation oder per Docker:
   ```powershell
   psql --single-transaction --variable ON_ERROR_STOP=1 --file roles.sql --file schema.sql --command 'SET session_replication_role = replica' --file data.sql --dbname "<Verbindungs-URL des neuen Projekts>"
   ```
   Danach App-Umgebungsvariablen (URL, anon-Key) auf das neue Projekt umstellen und neu bauen.

Probe ohne neues Projekt (zuletzt erfolgreich am 16.12.2026): Das Backup lässt sich in einen Wegwerf-Container mit demselben Postgres-Image wie die lokale Supabase einspielen. Die lokale Supabase muss laufen (`npx supabase start`). Das Image legt `auth` und `storage` nur als Grundgerüst an – in echten Projekten tun das die Auth- und Speicher-Dienste –, deshalb kommt deren Struktur (ohne Daten) aus der lokalen Instanz, und eingespielt wird als Superuser `supabase_admin`. Prüft, dass das Backup vollständig und lesbar ist; das Einspielen als `postgres` in ein echtes neues Projekt (oben) ersetzt es nicht.
```powershell
# Im Ordner mit roles.sql, schema.sql, data.sql (entschlüsselt, siehe oben)
$image = docker inspect supabase_db_kuechenzettel --format "{{.Config.Image}}"
docker run -d --name kz-restore-test -e POSTGRES_PASSWORD=wegwerf $image
foreach ($schema in 'auth', 'storage') {
  docker exec supabase_db_kuechenzettel pg_dump -U supabase_admin -d postgres --schema-only --schema=$schema -f "/tmp/$schema.sql"
  docker cp "supabase_db_kuechenzettel:/tmp/$schema.sql" "$schema.sql"
  docker cp "$schema.sql" "kz-restore-test:/tmp/$schema.sql"
  docker exec kz-restore-test psql -U supabase_admin -d postgres -q -v ON_ERROR_STOP=1 -c "drop schema $schema cascade" -f "/tmp/$schema.sql"
}
foreach ($f in 'roles.sql', 'schema.sql', 'data.sql') { docker cp $f "kz-restore-test:/tmp/$f" }
docker exec kz-restore-test psql -U supabase_admin -d postgres --single-transaction --variable ON_ERROR_STOP=1 --file /tmp/roles.sql --file /tmp/schema.sql --command 'SET session_replication_role = replica' --file /tmp/data.sql
# Nur Zeilen zählen, keine Inhalte ansehen, z. B.:
docker exec kz-restore-test psql -U supabase_admin -d postgres -c "select count(*) from public.item"
# Aufräumen
docker rm -f kz-restore-test
```
Ist `docker exec` beim ersten Aufruf zu früh, ein paar Sekunden warten, bis `docker exec kz-restore-test pg_isready -U postgres -h localhost` „accepting connections“ meldet.

Entschlüsselte Dumps enthalten echte Haushaltsdaten: nie ins Repo, nach Gebrauch löschen.

### KI-Funktionen (Edge Functions)

Einmalig den Gemini-API-Key als Secret im Supabase-Cloud-Projekt hinterlegen (eigener Schlüssel für die Produktion, im selben Google-Cloud-Projekt mit aktiver Abrechnung und Budget), danach die Funktion veröffentlichen – beides im Hauptordner, das Projekt ist bereits gelinkt:

```powershell
npx supabase secrets set GEMINI_API_KEY=<schlüssel>
npx supabase functions deploy recipe-import
```

Den Schlüssel nicht in Skripte oder die Shell-Historie anderer Rechner übernehmen; alternativ im Dashboard unter *Edge Functions → Secrets* eintragen. Nach Änderungen an einer Funktion erneut `functions deploy` ausführen – die App selbst braucht dafür kein Update. Logs: Dashboard → *Edge Functions → recipe-import → Logs*.

---

## CI

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) prüft bei jedem Push und Pull Request: App (Lint, Format, Typecheck, Jest), Edge Functions (Deno: Format, Lint, Typecheck) und Datenbank (Migrationen einspielen, RLS-Tests).
