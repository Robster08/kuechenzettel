# Redesign „Salbeigrün & Graphit“

> Stand: Dezember 2026. Visuelle Referenz: [`mockups/dark.webp`](mockups/dark.webp) und
> [`mockups/light.webp`](mockups/light.webp) (Designstudie mit Beispieldaten, keine echte App).
> Dieses Dokument macht daraus umsetzbare Arbeitspakete. Fachliche Anforderungen
> (`produktanforderungen.md`, `ux-flows.md`) haben Vorrang vor den Mockups.

## 1. Ziel

Ruhigeres, einheitlicheres Aussehen in Hell und Dunkel: Graphit als Grundton, Salbeigrün als
Markenfarbe, Bernstein für „knapp/fehlt“, Rot nur für „leer“. Die App soll den Mockups möglichst
nahekommen, ohne Funktionen zu verlieren oder Technik hinzuzufügen.

## 2. Leitplanken (gelten für jedes Paket)

- **Kein** Umbau an Datenbankschema, Sync, Outbox oder Geschäftsregeln (`app/src/domain`).
- **Keine** neuen Bibliotheken und keine eigene Schriftart (bleibt Roboto aus react-native-paper).
- **Keine** Beispiel- oder Platzhalterdaten; alles, was angezeigt wird, kommt aus der lokalen DB.
- Texte nur in `app/src/lib/de.ts`; Farben nur aus dem Theme bzw. den Paletten in `app/src/ui/`,
  keine Hex-Werte in Screens.
- Alle bestehenden Interaktionen bleiben: Antippen/Abhaken, langes Drücken, Wischen in der
  Listenansicht, Rückgängig-Hinweise, Teilen-Import, Kacheln/Liste umschaltbar, Plan als Liste
  oder Kalender, Portionsregler, Gekocht-Dialog usw.
- Bedienbarkeit: Tippflächen mindestens 48 dp, Text-Kontrast mindestens 4,5 : 1 (große Schrift
  und Symbole 3 : 1), Bedienungshilfen-Beschriftungen bleiben erhalten.
- Jedes Paket ist einzeln per OTA auslieferbar und einzeln zurücknehmbar.

## 3. Entscheidungen zu Abweichungen vom Mockup

| #   | Thema                           | Mockup                       | Entscheidung                                                                                                                                                                     | Status                                     |
| --- | ------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| E1  | Plan-Kalender                   | nur Wochenleiste + Liste     | Kalender (Tage als Zeilen, Layout A) **bleibt** als zweite Ansicht hinter dem Symbol oben rechts; er bekommt nur die neuen Farben.                                               | bestätigt                                  |
| E2  | Kategoriefarben der Liste       | drei verwandte Töne          | Prinzip „Farbe je Bereich“ **bleibt** (8 Töne, Wiederholung ab dem 9.), aber gedämpfter und auf den Graphit-/Salbei-Grund abgestimmt.                                            | bestätigt                                  |
| E3  | Schnellwahl „+ Brot + Butter …“ | Chips unter dem Eingabefeld  | Gibt es bereits („Häufig gekauft“, `topSuggestions`); in R2 nur neu gestaltet. R7 entfällt.                                                                                      | bestätigt                                  |
| E4  | Wochenleiste im Plan            | 7 Tage als Chips             | Nur in der **Listenansicht**; Antippen scrollt zum Tag. Punkt unter dem Tag = es ist etwas geplant. Im Kalender keine Leiste (zeigt die Tage schon).                             | Versuch – nach R5 auf dem Handy beurteilen |
| E5  | Symbole auf Listenkacheln       | bis zu fünf                  | Markierungen **wie bisher** (Hinweis „da“, Herkunft Rezept/Plan, Farbpunkt der Person), nur neu gestaltet. Kein Abhak-Kreis – die ganze Kachel bleibt die Tippfläche.            | bestätigt                                  |
| E6  | Grün doppelt belegt             | Marke und „da“ beide grün    | Statuschips tragen immer Text („da“, „knapp“, „leer“, „Alles da“); „da“ bekommt einen kühleren Grünton als die Marke, damit gefüllte Knöpfe und Status nicht verwechselt werden. | bestätigt                                  |
| E7  | Vorrat-Kennzahlen               | 12 geführt · 2 MHD · 2 knapp | Umsetzen aus vorhandenen Daten. „knapp“ zählt knapp **und** leer (= was nachgekauft werden sollte). Antippen filtert die Liste (seit 27.12.2026), „geführt“ oder nochmal tippen zeigt wieder alles.                                                | bestätigt                                  |

## 4. Design-Grundlagen (Tokens)

Richtwerte aus den Mockups; in R0 per Kontrastprüfung feinjustieren. Umsetzung in
`app/src/ui/theme.ts` (Material-3-Rollen), `categoryPalette.ts`, `PantryStatusChip.tsx`.

| Rolle                        | Hell                  | Dunkel                | Verwendung                                         |
| ---------------------------- | --------------------- | --------------------- | -------------------------------------------------- |
| `background`                 | `#F4F5F0`             | `#161B18`             | Bildschirmgrund                                    |
| `surface`                    | `#F4F5F0`             | `#1C221F`             | Kopfzeile, Tab-Leiste                              |
| `elevation.level1–2`         | `#FFFFFF` / `#EEF1EB` | `#222A25` / `#28302B` | Karten, Tagesblöcke, Eingabefelder                 |
| `surfaceVariant`             | `#E6EBE4`             | `#2C3530`             | Segmentknopf, Suchfeld                             |
| `primary`                    | `#2E6B4A`             | `#A8D8B9`             | Markenfarbe: aktiver Tab, Hauptknöpfe, „heute“     |
| `onPrimary`                  | `#FFFFFF`             | `#0F2A1B`             |                                                    |
| `primaryContainer`           | `#D3EBDC`             | `#2F4D3C`             | „Fehlendes für die Woche“, aktiver Tab-Hintergrund |
| `onPrimaryContainer`         | `#0F3A24`             | `#CDEBD7`             |                                                    |
| `tertiary` (Bernstein)       | `#8A5A00`             | `#F2C46B`             | „knapp“, „fehlt“, MHD-Hinweise                     |
| `tertiaryContainer`          | `#FBE7B8`             | `#3D3115`             | Badges „3 fehlen“                                  |
| `error`                      | `#B3261E`             | `#F2B8B5`             | „leer“, abgelaufen                                 |
| `errorContainer`             | `#F9DEDC`             | `#4A1D1A`             | Chip „leer“                                        |
| `outline` / `outlineVariant` | `#7A857E` / `#D5DCD4` | `#6B7770` / `#36403A` | Rahmen, Trennlinien                                |

- **Formen:** Karten und Kacheln 16 dp Radius, Eingabefelder und Knöpfe 12 dp, Chips voll rund.
- **Abstände:** Bildschirmrand 16 dp, zwischen Karten 8 dp, innerhalb von Karten 12–16 dp.
- **Schrift:** Material-3-Stufen von Paper; Bildschirmtitel `headlineMedium` fett, Bereichstitel
  `titleSmall` in Bereichsfarbe, Nebentexte `bodySmall` in `onSurfaceVariant`.
- Bisheriges Orange (`tertiary`) für „heute“ und umgerechnete Mengen wird durch `primary` ersetzt.

## 5. Arbeitspakete

Nach jedem Paket: `npm run check`, Screenshots hell und dunkel im Emulator neben dem Mockup,
Eintrag in `releaseNotes`, dann Freigabe auf dem Handy abwarten.

### R0 – Designsystem

- Tokens aus Abschnitt 4 in `theme.ts` (hell + dunkel), inklusive `roundness`.
- `categoryPalette.ts` gedämpft neu abstimmen (E2), `PantryStatusChip`-Farben nach E6.
- Kontrast als Jest-Test: reine Funktion für das Kontrastverhältnis zweier Farben, Test über alle
  Text-/Grund-Paare des Themes und der Paletten (≥ 4,5 : 1).
- Stellen mit festen Farben oder `tertiary` als „Hervorhebung“ auf Theme-Rollen umstellen.
- **Fertig, wenn:** alle Ansichten hell und dunkel die neuen Farben zeigen, keine Hex-Werte mehr
  außerhalb von `app/src/ui/theme.ts` und den Paletten, Kontrasttest grün.

### R1 – Navigation und Rahmen

- Tab-Leiste: aktiver Tab mit Pillen-Hintergrund (`primaryContainer`), Symbole wie bisher.
- Kopfzeile je Tab: großer Titel links, Zahnrad rechts; unter „Liste“ die Zahl offener Artikel
  („9 Artikel offen“).
- Einheitliche Bildschirmränder und Kartenabstände; Hinweis unten (Snackbar) und Dialoge in
  Theme-Farben mit 16 dp Radius.
- **Fertig, wenn:** alle vier Tabs denselben Rahmen haben wie im Mockup und Navigation,
  Einstellungen und Zurück wie bisher funktionieren.

### R2 – Einkaufsliste

- Eingabezeile und die zwei Knöpfe (Text einfügen, Einkaufsmodus) als getönte Flächen.
- Kacheln nach Mockup, Markierungen wie bisher (E5), Menge in Bereichsfarbe, Spezifikation
  klein darunter; Bereichstitel mit Anzahl rechts.
- „Zuletzt gekauft“ als aufklappbare Karte.
- Listenansicht (Wischen) im selben Stil.

### R3 – Vorrat

- Kennzahlenzeile (E7), Kasten „Zuerst verbrauchen“ (bisher „läuft bald ab“) als Karte mit
  Bernstein-Akzent.
- Lagerort-Gruppen als Karten mit Titel und Anzahl; Zeilen mit Einkaufswagen und Statuschip.

### R4 – Rezepte

- Rezeptkarten: Symbol, Titel, „4 Portionen · 35 Min. · 7 Zutaten“, Badge „Alles da“ / „3 fehlen“.
- Knopf „Neues Rezept“ als gefüllter Knopf unten rechts.
- Rezeptansicht und Formular nur über die Tokens angleichen (kein Mockup vorhanden).

### R5 – Plan

- Wochenleiste (E4) und Knopf „Fehlendes für die Woche“ über die volle Breite
  (ersetzt das Einkaufswagen-Symbol in der Wochenzeile).
- Tagesblöcke als Karten, „Heute · Montag“ hervorgehoben; leerer Slot zeigt „Eintragen“.
- Kalenderansicht bleibt (E1), nur Farben.

### R6 – Dialoge und Einstellungen

- Alle Dialoge (Planen, Portionen, Gekocht, Auf die Liste, Teilen, Import …) und die
  Einstellungen in einheitlichem Stil: Titel, Inhalt, Aktionen rechts, Hauptaktion gefüllt.

### R7 – entfällt

- Die Schnellwahl gibt es schon (E3).

## 6. Reihenfolge und Freigabe

R0 und R1 zusammen umsetzen und dann **anhalten**: Freigabe auf dem Handy. Danach R2–R6 einzeln,
jeweils mit Freigabe.

**Stand (21.12.2026):** R0–R6 umgesetzt und per OTA veröffentlicht. Offen ist nur E4: die
Wochenleiste im Plan auf dem Handy beurteilen.
