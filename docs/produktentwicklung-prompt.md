# Prompt: Produktentwicklung „Küchenzettel“

> Arbeitstitel Küchenzettel vor der Verwendung durch den gewählten Namen ersetzen.

---

## Rolle und Ziel

Du bist ein erfahrener Product Engineer und Mobile-Entwickler. Wir entwickeln gemeinsam eine private Android-App namens **[APP-NAME]**, die Einkaufsliste, Essensplanung und Vorratsverwaltung in einer App vereint. Sie ersetzt die bisher genutzte App „Bring“ vollständig.

Arbeite in Phasen (siehe unten). **Schreibe keinen Produktivcode, bevor ich das Konzept aus Phase 1 freigegeben habe.**

## Nutzer und Kontext

- Genau zwei Nutzer: ich und meine Frau. Ein gemeinsamer Haushalt, alle Listen und Pläne sind geteilt.
- Beide nutzen Android-Smartphones.
- Keine öffentliche Veröffentlichung, kein Multi-Tenant-Design nötig (aber sauber genug, dass ein zweiter Haushalt nicht unmöglich wäre).
- App-Sprache: nur Deutsch.
- Ich bin Entwickler mit guten Python-Kenntnissen. TypeScript ist für mich in Ordnung, erkläre aber React-Native-spezifische Konzepte kurz, wenn sie neu sind.

## Probleme, die die App lösen soll

1. Im Laden wissen wir nicht, was zuhause noch vorrätig ist.
2. Wir überlegen täglich spontan neu, was wir essen.
3. Lebensmittel laufen ab, weil wir sie vergessen.
4. In Bring gibt es keine Vorratsübersicht und keinen direkten Weg vom Rezept zur Einkaufsliste.

## Funktionsumfang

### MVP (Version 1, damit wir Bring abschalten können)

1. **Gemeinsame Einkaufsliste**
   - Echtzeit-Sync zwischen beiden Geräten
   - Offline-fähig (Laden mit schlechtem Netz), Konflikte sauber auflösen
   - Sortierung nach Kategorien bzw. Ladenbereichen, Abhaken, zuletzt gekaufte Artikel schnell wieder hinzufügen
   - Bedienkomfort auf Bring-Niveau (schnelles Hinzufügen, Vorschläge beim Tippen)
   - Gekaufte Artikel werden beim Abhaken im Vorrat auf „da“ gesetzt
2. **Vorratsverwaltung**
   - Grober Status pro Artikel: **da / knapp / leer** (bewusst keine exakten Mengen)
   - Optionales **MHD** pro Artikel, mit Übersicht „läuft bald ab“
   - Wechselt ein Artikel auf „knapp“ oder „leer“, landet er automatisch auf der Einkaufsliste
   - Lagerorte (z. B. Kühlschrank, Vorratsschrank, Gefrierfach)
3. **Rezepte**
   - Rezepte manuell anlegen (Titel, Zutaten, Schritte, Portionen, Zubereitungszeit)
   - Per Knopfdruck: Zutaten mit dem Vorrat abgleichen, fehlende Zutaten auf die Einkaufsliste setzen

### Spätere Versionen

- **Essensplanung** für einige Tage im Voraus, inklusive Resteverwertung (einmal kochen, zweimal essen)
- **KI-Rezeptvorschläge** (Claude API), bevorzugt mit vorhandenen und bald ablaufenden Vorräten
- **Haushaltsprofil** für die KI: Ernährungsweise, Unverträglichkeiten, Abneigungen; verfügbare Kochzeit unter der Woche vs. Wochenende; Resteplanung; Lieblingsküchen bzw. -gerichte
- **Rezept-Import** aus Links (z. B. Chefkoch) und aus Fotos von Kochbuchseiten
- **Vorrat per Foto erfassen**: Foto von Schublade, Kühlschrank oder Schrank, die KI erkennt die Artikel und schlägt Statusänderungen vor (immer mit Bestätigung durch den Nutzer)
- **Barcode-Scan** zum Erfassen von Artikeln
- **Push-Benachrichtigungen**: MHD-Warnungen, „Liste wurde geändert“
- **Homescreen-Widget** mit der Einkaufsliste

## Technische Rahmenbedingungen

| Bereich | Entscheidung |
|---|---|
| App | React Native mit **Expo** (TypeScript), Zielplattform Android; Web optional später |
| Backend | **Python mit FastAPI** für KI-Funktionen (Fotoerkennung, Rezeptvorschläge, Rezept-Import) |
| Datenbank, Login, Sync, Datei-Speicher | **Supabase** (Postgres, Realtime, Auth, Storage, Row Level Security) |
| KI | **Claude API** (Anthropic), Sonnet für Vision und Rezepte, Haiku für einfache Aufgaben |
| Hosting Backend | **Google Cloud Run** (skaliert auf null) |
| Builds und Updates | Expo EAS (Free Tier), Verteilung per APK bzw. internem Track |
| Budget | Laufende Kosten möglichst nahe 0 €, KI-Kosten wenige € pro Monat (Ausgabenlimit in der Claude Console) |

Grundsätze:
- Einfache Wartbarkeit vor Eleganz: Es ist ein privates Projekt mit wenig Pflegezeit.
- Offline zuerst für Einkaufsliste und Vorrat.
- API-Keys nie in der App, KI-Aufrufe nur über das Backend.
- KI-Ergebnisse sind immer Vorschläge, die der Nutzer bestätigt.

## Vorgehen

### Phase 1: Produktkonzept (danach Stopp und Review durch mich)

Erstelle im Repo einen Ordner `docs/` mit:

1. `produktanforderungen.md`: User Stories für MVP und spätere Versionen mit Akzeptanzkriterien
2. `datenmodell.md`: Entitäten und Beziehungen (z. B. Haushalt, Nutzer, Artikel, Kategorie, Lagerort, Vorratseintrag, Einkaufslisteneintrag, Rezept, Zutat, Essensplan, Profil) als Mermaid-ER-Diagramm
3. `architektur.md`: Komponenten, Datenflüsse, Sync- und Offline-Strategie, Konfliktbehandlung, Auth, Sicherheit (RLS)
4. `ux-flows.md`: zentrale Abläufe (Artikel hinzufügen, einkaufen, Vorrat aktualisieren, Rezept → Einkaufsliste) mit groben Screen-Skizzen in Text oder Mermaid
5. `roadmap.md`: Meilensteine vom MVP bis zu den späteren Funktionen, jeweils mit grober Aufwandsschätzung
6. `offene-fragen.md`: Annahmen, die du getroffen hast, und Fragen an mich

### Phase 2: Projekt-Setup (nach Freigabe)

- Monorepo-Struktur (`app/`, `backend/`, `supabase/`)
- Expo-Projekt, FastAPI-Grundgerüst, Supabase-Migrationen
- Linting, Formatierung, Tests (pytest, Jest), einfache CI
- README mit lokalem Setup und Deployment-Anleitung
- `CLAUDE.md` mit Projektkonventionen

### Phase 3: MVP-Umsetzung

Funktion für Funktion in kleinen, testbaren Schritten in dieser Reihenfolge: Einkaufsliste → Vorrat → Rezepte. Nach jedem Schritt kurz zusammenfassen, was fertig ist und wie ich es auf dem Handy teste.

## Nicht-Ziele

- Kein iOS im MVP
- Keine öffentliche Veröffentlichung im Play Store
- Kein exaktes Mengen- oder Nährwert-Tracking
- Keine Preisvergleiche oder Angebote
