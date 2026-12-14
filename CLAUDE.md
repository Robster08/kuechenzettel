# CLAUDE.md – Küchenzettel

Private Android-App (2 Nutzer, ein Haushalt): Einkaufsliste, Vorrat, Rezepte. Konzept in `docs/` – bei fachlichen Fragen zuerst dort nachlesen, Abweichungen dort nachziehen.

## Zusammenarbeit
- Antworten und Erklärungen auf **Deutsch**. Der Entwickler kennt Python gut; React-Native-/Expo-Konzepte kurz erklären, wenn sie neu sind.
- In kleinen, testbaren Schritten arbeiten (Reihenfolge laut `docs/roadmap.md`). Nach jedem Schritt: was ist fertig, wie teste ich es auf dem Handy.
- Wartbarkeit vor Eleganz: wenig Abhängigkeiten, wenig Infrastruktur, keine Abstraktion auf Vorrat.

## Öffentliches Repo – keine Geheimnisse, keine persönlichen Daten
Das GitHub-Repo ist **öffentlich**. Der Code darf einsehbar sein, aber Folgendes darf **nie** eingecheckt werden – auch nicht in Tests, Kommentaren, Doku, Seed-Daten oder Commit-Nachrichten:
- **Schlüssel und Zugangsdaten:** Supabase `service_role`-Key, JWT-Secret, Datenbank-Passwort, Claude-API-Key, Google-OAuth-Client-Secret, Expo-/EAS-Tokens, GitHub-Tokens, Signatur-Keystores (`*.jks`, `*.keystore`), `google-services.json`, Service-Account-Dateien.
  - Erlaubt sind nur öffentliche Werte: Supabase-Projekt-URL und anon-Key (durch RLS geschützt) – und auch die nur über Umgebungsvariablen (`.env.local`, EAS-Umgebungsvariablen), nicht im Code.
- **Persönliche Daten:** echte Namen, E-Mail-Adressen, Telefonnummern, Adressen, Arbeitgeber, lokale Pfade mit Nutzernamen. In Doku und Tests neutral formulieren („Person 1“, „Person 2“, `a@test.local`).
- **Echte Haushaltsdaten:** Datenbank-Dumps, Backups, Exporte, Screenshots mit echten Listen.

Umsetzung:
- Geheimnisse liegen lokal in `.env.local` / `backend/.env` (per `.gitignore` ausgeschlossen), in der Cloud in EAS-Umgebungsvariablen, GitHub-Actions-Secrets bzw. Google Secret Manager. Für jede neue Variable eine `.env.example` mit leerem Wert pflegen.
- Neue Dateiarten mit Geheimnissen sofort in die `.gitignore` aufnehmen.
- **Vor jedem Commit** `git diff --cached` auf Geheimnisse und persönliche Daten durchsehen und `gitleaks git --redact .` ausführen (lokal per winget installiert). Die CI prüft zusätzlich die ganze Historie mit gitleaks (Job „Secret-Scan“).
- Commits laufen unter dem GitHub-Namen und der anonymen GitHub-Adresse (`…@users.noreply.github.com`, in der lokalen Git-Config gesetzt) – nie Klarnamen oder private E-Mail eintragen.
- Ist doch etwas Geheimes gepusht worden: **Schlüssel sofort beim Anbieter widerrufen und neu erzeugen** (Löschen aus der Historie allein reicht nicht, das Repo kann bereits kopiert sein), danach Historie bereinigen.

## Sprache im Code
- **Bezeichner englisch** (Tabellen, Spalten, Funktionen, Variablen, Dateinamen). Zuordnung zu den deutschen Fachbegriffen: `docs/datenmodell.md`, Abschnitt 6.
- **Oberflächentexte deutsch**, ausschließlich in `app/src/lib/de.ts` – keine Texte direkt in Komponenten.
- Kommentare, Docstrings, Testnamen und Commit-Nachrichten deutsch.

## Struktur
```
app/        Expo (TypeScript). Routen in app/src/app (Expo Router), Fachlogik in app/src/domain (reine Funktionen),
            lokale DB in app/src/db, Sync in app/src/sync, UI-Bausteine in app/src/ui, Clients/Texte in app/src/lib
backend/    FastAPI, Paket in backend/src/kuechenzettel_api, Tests in backend/tests (nur KI-Funktionen, ab V3)
supabase/   config.jsonc, migrations/ (SQL), tests/database/ (pgTAP)
docs/       Konzept
```

## Architektur-Regeln (nicht verletzen)
- **Offline zuerst:** Die UI liest nur aus der lokalen SQLite-DB. Schreiben = lokale Transaktion + Patches in die Outbox; der Sync gleicht mit Supabase ab.
- **Geschäftsregeln im Client** (`app/src/domain`), nicht als DB-Trigger. Jede Regel hat Jest-Tests.
- **Deterministische IDs** für `shopping_item` und `pantry_item`: `perItemId()` aus `app/src/domain/ids.ts`. Den Namensraum dort nie ändern.
- **Nie hart löschen** in synchronisierten Tabellen: `deleted_at` setzen. `shopping_item` wird nicht gelöscht, sondern `state = 'removed'`.
- **RLS auf jeder Tabelle**, Zugriff über `household_id in (select public.my_household_ids())`. Neue Tabellen in der Migration in die Schleifen für Trigger/RLS/Realtime aufnehmen und im pgTAP-Test abdecken.
- **Keine Secrets in der App.** Nur `EXPO_PUBLIC_SUPABASE_URL` und der anon-Key. KI nur über das Backend; Claude-API-Key nur im Backend (Secret Manager).
- **KI-Ergebnisse sind Vorschläge**, gespeichert wird erst nach Bestätigung durch den Nutzer.

## Befehle
App (in `app/`):
- `npx expo install <paket>` statt `npm install` für Laufzeit-Pakete (wählt SDK-kompatible Versionen). Dev-Pakete: `npx expo install <paket> -- --save-dev`.
- `npm run check` – ESLint, Prettier, TypeScript, Jest. **Vor jedem „fertig“ ausführen.**
- `npm run db:generate` – nach Änderungen an `src/db/schema.ts`: erzeugt eine neue lokale Migration und bündelt sie in `src/db/migrations/migrations.ts`. Erzeugte Migrationen nie von Hand ändern.
- `npm start` / `npx expo run:android` (Development Build nötig, kein Expo Go).
- Expo ändert APIs mit jedem SDK: vor Code an Expo-/RN-APIs die Doku zur installierten Version lesen (siehe `app/AGENTS.md`).

Backend (in `backend/`): `uv sync`, `uv run pytest`, `uv run ruff check .`, `uv run ruff format .`, Pakete mit `uv add`.

Datenbank (im Hauptordner, Docker Desktop muss laufen):
- `npx supabase start` / `stop` / `status`
- Neue Migration: `npx supabase migration new <name>` – bestehende Migrationen nie nachträglich ändern, sobald sie in die Cloud gepusht sind.
- `npx supabase db reset` (alles neu einspielen), `npx supabase test db` (pgTAP-Tests).

## Umgebung
- Windows, PowerShell. Repo liegt bewusst **außerhalb von OneDrive** (`C:\dev\kuechenzettel`).
- Einrichtung eines Rechners: `scripts/bootstrap.ps1` (siehe README). Kommen neue Werkzeuge, Abhängigkeiten oder Umgebungsvariablen dazu, das Skript mitpflegen. Es muss mit Windows PowerShell 5.1 laufen (kein `&&`, kein ternärer Operator) und als UTF-8 mit BOM gespeichert bleiben.
- Kein Staging: lokal (Supabase in Docker) und Produktion (Supabase Cloud, Frankfurt).
- Commit-Nachrichten deutsch, kurz, im Imperativ („Füge Vorratsstatus hinzu“).
