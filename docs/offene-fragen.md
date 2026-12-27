# Annahmen, Entscheidungen und offene Fragen – Küchenzettel

> Entscheidungen aus der Konzeptphase, seither nachgeführt (Stand: 27.12.2026). Es ist nichts mehr offen.

## A. Getroffene Entscheidungen

| # | Thema | Entscheidung | Folgen in den Dokumenten |
|---|---|---|---|
| E1 | App-Name | **Küchenzettel** (Paketname z. B. `de.kuechenzettel.app`) | Arbeitstitel-Hinweis entfernt |
| E2 | Codesprache | **Alles Englisch** in Datenbank und Code, Oberfläche deutsch | `datenmodell.md` komplett umgestellt, Zuordnungstabelle in Abschnitt 6; Architektur und UX-Flows angepasst |
| E3 | Vorrat | **Ein MHD je Artikel** (frühestes Datum pflegen) | Annahme bestätigt |
| E4 | Anmeldung | **Google + E-Mail** als Fallback; die E-Mail enthält **Code und Magic Link** (Code, weil der Link lokal am Handy nicht aufgeht) | Wie in `architektur.md` beschrieben |
| E5 | Bring-Daten | **Kein Import**, frischer Start | Story E2 entfällt, Startdaten (A3) werden Muss, M4 ohne Import |
| E6 | Listen | **Eine Liste**, eine Kategorie-Reihenfolge | Annahmen bestätigt |
| E7 | Konten | **Nur GitHub vorhanden**; Supabase und Expo werden in M0 angelegt, Google Cloud erst in V3 (KI inzwischen über Gemini im Google-Cloud-Projekt statt Anthropic) | M0 um Kontenanlage ergänzt |
| E8 | Lokale Entwicklung | **Mit Docker Desktop** auf dem **privaten Rechner** (kostenlos), ist aber noch nicht installiert | Installation als erster Schritt in M0, M0 auf 4 Abende erhöht |
| E9 | Testgerät | **Echtes Handy und Emulator** | M0 um Android Studio und Debugging-Einrichtung ergänzt |
| E10 | Vorrat-Umfang | **Alles** erfassbar; Gewürze in den Startdaten mit „nicht automatisch auf die Liste“ | Startdaten entsprechend |
| E11 | Mengen | Ursprünglich Freitext. **Geändert nach dem ersten Handytest:** Mengen-Dialog mit Einheit (Stück, g, kg, ml, l, Packung) und Schnellwahl, per langem Drücken schon beim Hinzufügen (Vorschlag/Chip), sonst optional danach bzw. per langem Drücken auf den Eintrag; gespeichert weiter als Text in der Spezifikation, Einheit je Artikel gemerkt (lokal) | B1 und B8 angepasst |
| E12 | Wer hat’s hinzugefügt | **Farbpunkt, abschaltbar** | B9 präzisiert |
| E13 | Einkaufsmodus | **In M1** | Neue Story B10, M1 Schritt 7 |
| E14 | Mahlzeiten im Plan | **Mittag- und Abendessen**, kein Frühstück | P1 angepasst |
| E15 | Infrastruktur | Supabase in **Frankfurt** (KI über Supabase Edge Functions statt Cloud Run, entschieden 16.12.2026), GitHub-Repo **`kuechenzettel`** (inzwischen öffentlich, siehe `CLAUDE.md`), nächtliches **Backup** als verschlüsseltes Artefakt, **KI-Limit 5 €/Monat**. Sentry war ab M4 vorgesehen, ist aber nicht eingebunden (bei Bedarf später) | Roadmap und Architektur angepasst |

## B. Weiterhin gültige Annahmen

| # | Annahme | Auswirkung, falls falsch |
|---|---|---|
| A2 | **Ein Listeneintrag je Artikel.** „2× Milch“ steht als Spezifikation am selben Eintrag, nicht als zwei Einträge. | Wie in Bring – sollte passen. |
| A5 | **Eigene Sync-Schicht** statt PowerSync o. ä. (Begründung in `architektur.md` 3.1). | PowerSync würde M1 um ca. 2 Abende verkürzen, aber einen weiteren Dienst ins Spiel bringen. |
| A6 | **Kein eigenes Backend**: Server-Code nur für KI, als Supabase Edge Functions (ab M3b). | Braucht eine KI-Aufgabe mehr als 150 s oder 256 MB, käme doch ein eigener Dienst (z. B. Cloud Run) dazu. |
| A7 | Rezeptschritte als eigene Zeilen statt ein Textfeld. | Ein Markdown-Feld wäre einfacher; Konflikte nur bei gleichzeitiger Bearbeitung desselben Rezepts. |
| A9 | Startdaten (Kategorien, Lagerorte, ~150 Artikel) als JSON-Datei, die beim Anlegen des Haushalts eingespielt wird. | Umgesetzt: `app/src/db/startdata.json`; frei änderbar, gilt nur für neu angelegte Haushalte. |
| A11 | Verteilung als **APK per EAS-Link**, kein Play-Store-Konto. | Native Änderungen müssen per neuem APK installiert werden; JS-Änderungen kommen per EAS Update. |
| A12 | Kein Staging-System; Entwicklung gegen lokale Supabase, Produktion = echte Daten. | – |
| A13 | Rezepte im MVP ohne Foto und ohne Tags. | So umgesetzt; Kategorien (Tags) kamen in V3 dazu, Rezeptbilder stehen auf der Roadmap. |

## C. Offene Fragen

Keine. Die letzte Frage (Beispiele für das Haushaltsprofil) hat sich mit V3 erledigt: Das Profil füllt der Haushalt in der App aus.
