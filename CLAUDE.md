# CLAUDE.md – Küchenzettel

Private Android-App (2 Nutzer, ein Haushalt): Einkaufsliste, Vorrat, Rezepte. Konzept in `docs/` – bei fachlichen Fragen zuerst dort nachlesen, Abweichungen dort nachziehen.

## Zusammenarbeit
- Antworten und Erklärungen auf **Deutsch**. Robin ist Python-Entwickler; React-Native-/Expo-Konzepte kurz erklären, wenn sie neu sind.
- In kleinen, testbaren Schritten arbeiten (Reihenfolge laut `docs/roadmap.md`). Nach jedem Schritt: was ist fertig, wie teste ich es auf dem Handy.
- Wartbarkeit vor Eleganz: wenig Abhängigkeiten, wenig Infrastruktur, keine Abstraktion auf Vorrat.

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
- `npm start` / `npx expo run:android` (Development Build nötig, kein Expo Go).
- Expo ändert APIs mit jedem SDK: vor Code an Expo-/RN-APIs die Doku zur installierten Version lesen (siehe `app/AGENTS.md`).

Backend (in `backend/`): `uv sync`, `uv run pytest`, `uv run ruff check .`, `uv run ruff format .`, Pakete mit `uv add`.

Datenbank (im Hauptordner, Docker Desktop muss laufen):
- `npx supabase start` / `stop` / `status`
- Neue Migration: `npx supabase migration new <name>` – bestehende Migrationen nie nachträglich ändern, sobald sie in die Cloud gepusht sind.
- `npx supabase db reset` (alles neu einspielen), `npx supabase test db` (pgTAP-Tests).

## Umgebung
- Windows, PowerShell. Repo liegt bewusst **außerhalb von OneDrive** (`C:\dev\kuechenzettel`).
- Kein Staging: lokal (Supabase in Docker) und Produktion (Supabase Cloud, Frankfurt).
- Commit-Nachrichten deutsch, kurz, im Imperativ („Füge Vorratsstatus hinzu“).
