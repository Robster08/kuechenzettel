# Roadmap – Küchenzettel

> Stand: Dezember 2026 – M0 und M1 fertig, M4 (Release-APK, Backup) vorgezogen; die App läuft im Parallelbetrieb auf beiden Handys. M2, M3 und M3b (Import aus Text, KI, Teilen) fertig, Backup-Wiederherstellung erprobt; V2 Essensplanung fertig; Redesign „Salbeigrün & Graphit“ (R0–R6) fertig, neues App-Symbol mit Build versionCode 5 (21.12.2026). Aufwand in **Abenden à ca. 2–3 Stunden** konzentrierter Arbeit mit Claude Code, inkl. Testen auf dem Handy. Schätzungen sind grob (±50 %); die größten Unsicherheiten sind markiert.

## Überblick

```mermaid
gantt
    dateFormat  X
    axisFormat  %s
    title Meilensteine (Abende, kumuliert)
    section MVP
    M0 Setup              :m0, 0, 4
    M1 Einkaufsliste      :m1, after m0, 7
    M2 Vorrat             :m2, after m1, 4
    M3 Rezepte            :m3, after m2, 4
    M4 Umstieg            :m4, after m3, 2
    section Später
    V2 Essensplanung      :v2, after m4, 4
    V3 KI                 :v3, after v2, 8
    V4 Komfort            :v4, after v3, 6
```

| Meilenstein | Inhalt | Aufwand | Ergebnis | Stand |
|---|---|---|---|---|
| **M0 Setup** | Docker Desktop installieren, Konten anlegen (Supabase, Expo), Monorepo, Expo-Dev-Build auf beiden Handys, Supabase lokal + Cloud, Migrationen, RLS-Grundgerüst, Lint/Tests/CI, README, CLAUDE.md | 4 Abende | Leere App mit Login läuft auf beiden Geräten | ✅ erledigt |
| **M1 Einkaufsliste** | Haushalt & Einladung, Startdaten, lokale DB, **Sync-Engine** (Outbox, Push, Pull, Realtime), Liste mit Kategorien, Schnell-Eingabe mit Vorschlägen, Abhaken, Zuletzt gekauft, Offline-Anzeige | 7 Abende ⚠ | Liste ist auf Bring-Niveau nutzbar | ✅ erledigt |
| **M2 Vorrat** | Vorratsübersicht, Status-Wechsel, Regeln Liste ↔ Vorrat, MHD + „läuft bald ab“, Lagerorte | 4 Abende | Vorrat und Liste greifen ineinander | ✅ erledigt |
| **M3 Rezepte** | Rezepte anlegen/bearbeiten, Übersicht mit Verfügbarkeit, Rezept → Liste | 4 Abende | MVP vollständig | ✅ erledigt |
| **M4 Umstieg** | Feinschliff aus Alltagstest (1–2 Wochen parallel), Backup-Job, Release-APK | 2 Abende | **Bring abgeschaltet** | 🔶 vorgezogen: Release und Backup erledigt, Parallelbetrieb läuft |
| **V2 Essensplanung** | Plan-Tab, Rezepte einplanen, Reste, „Fehlendes für die Woche“ | 4 Abende | Wochenplanung | ✅ erledigt |
| **Redesign** | Neues Erscheinungsbild „Salbeigrün & Graphit“ für alle Ansichten (Briefing `docs/redesign.md`), neues App-Symbol | – (eingeschoben) | Einheitlicher, ruhigerer Stil | ✅ erledigt |
| **V3 KI** | KI über Supabase Edge Functions, Haushaltsprofil, Rezeptvorschläge, Import aus Link, Import aus Foto, Vorrat per Foto, Rezeptbilder | 10–11 Abende ⚠ | KI-Funktionen | später |
| **V4 Komfort** | MHD-Benachrichtigungen (lokal), Push „Liste geändert“, Barcode-Scan, Widget | 6 Abende ⚠ | Komfort auf Alltagsniveau | 🔶 MHD-Erinnerung umgesetzt (neuer Build nötig) |

**Summe MVP (M0–M4): ca. 21 Abende** – bei zwei Abenden pro Woche gut zwei Monate.
**Summe bis V4: ca. 39 Abende.**

## Details und Risiken

### M0 – Setup
- Expo-Projekt mit TypeScript, Expo Router, React Native Paper, Drizzle + expo-sqlite.
- FastAPI-Grundgerüst schon anlegen (Healthcheck, Dockerfile, Tests), aber noch nicht deployen. *(Später verworfen: KI läuft über Supabase Edge Functions, siehe V3; das Gerüst wurde mit M3b entfernt.)*
- **Docker Desktop ist noch nicht installiert** – erster Schritt von M0, mit Schritt-für-Schritt-Anleitung im README: Docker Desktop für Windows mit WSL-2-Backend installieren (Admin-Rechte und ein Neustart nötig), danach `docker run hello-world` als Test. Entwickelt wird auf dem privaten Rechner, Docker Desktop ist dort kostenlos.
- **Testen auf Handy und Emulator:** Android Studio installieren (nur für den Emulator und die Android-SDK-Werkzeuge), ein Emulator-Gerät anlegen; dazu USB-/WLAN-Debugging auf dem eigenen Handy einrichten. Beides beschreibt das README.
- Öffentliches GitHub-Repo `kuechenzettel` (daher keine Geheimnisse und keine persönlichen Daten im Repo, siehe `CLAUDE.md`); Supabase-Projekt in Frankfurt (`eu-central-1`).
- Supabase CLI lokal (startet Postgres, Auth, Realtime und Storage als Docker-Container), erste Migration mit `household`/`household_member`/RLS.
- GitHub Actions: Lint + Typecheck + Jest, Ruff + pytest, Migrationen gegen lokale Supabase.
- ⚠ Erster EAS-Build und Installation auf dem Handy dauert erfahrungsgemäß länger als gedacht.

### M1 – Einkaufsliste (größter Brocken)
Reihenfolge in kleinen Schritten, jeweils auf dem Handy testbar:
1. Login + Haushalt anlegen + Einladung (zweites Handy tritt bei)
2. Lokales Schema + Startdaten, Liste nur lokal (ohne Sync) mit Schnell-Eingabe
   - Stand: erledigt. Schnell-Eingabe mit Vorschlägen (unscharf), Spezifikation aus der Eingabe („Milch 2 l“), keine Doppelten, Gruppierung nach Kategorie, Abhaken mit Kauf-Log und Vorrat → `da`, Rückgängig per Snackbar.
   - Nachgezogen (Dezember 2026): Kategorie und Standard-Lagerort neuer Artikel werden geraten (`src/domain/categoryGuess.ts`): Vorbild ist ein bestehender Artikel mit passendem Wortende („Kirschtomaten“ → „Tomaten“), sonst eine Stichwortliste; ohne Treffer „Sonstiges“. Ändern per langem Drücken, siehe Schritt 8.
3. Push/Pull ohne Realtime (Aktualisieren per Wischen nach unten)
   - Stand: erledigt. `sync_push` (Migration `…_sync_push.sql`, pgTAP-Tests), Push aus der Outbox, Pull je Tabelle ab Cursor, abgelehnte Patches bleiben markiert stehen. Doppelte neue Artikel leitet seit Schritt 5 der Server um.
4. Realtime-Hinweise, Offline-Anzeige, Backoff
   - Stand: erledigt. Realtime-Ereignisse lösen einen Pull aus (entprellt 300 ms), Netz-Rückkehr per NetInfo, 60-s-Takt für die Outbox, Backoff 2 s … 5 min (`src/sync/status.ts`), Anzeige im Kopf (offline / Abgleich hakt / wird übertragen).
5. Konfliktfälle: doppelte neue Artikel, ID-Umleitung – mit automatisierten Tests
   - Stand: erledigt. `sync_push` leitet doppelte Artikel auf den bestehenden um, der Client schreibt lokale Zeilen und Outbox um (pgTAP- und Jest-Tests mit zwei simulierten Geräten). Beim Zusammenführen gewinnt die zuletzt angekommene Spezifikation; eine leere überschreibt seit Dezember 2026 keine vorhandene mehr (`rewriteEntry` in `src/sync/logic.ts`).
6. Kategorie-Sortierung, Zuletzt gekauft, Vorschlagschips, Rückgängig
   - Stand: erledigt. Einstellungen → Kategorien (Pfeile statt Drag & Drop), „Zuletzt gekauft“ eingeklappt unter der Liste (30 Tage, Antippen = Rückgängig bis 15 min, sonst wieder öffnen), Chips mit den häufigsten Artikeln bei leerem Eingabefeld.
7. Einkaufsmodus und Farbpunkt „wer hat’s hinzugefügt“ (beide klein)
   - Stand: erledigt. Einkaufswagen-Schalter neben dem Eingabefeld: Display bleibt an (`expo-keep-awake`, neuer Development-Build nötig), größere Zeilen, Eingabe eingeklappt; endet beim Verlassen der Liste. Farbpunkt je Person (eigene Farbe aus `household_member.color`, sonst Palette in Beitrittsreihenfolge), abschaltbar in den Einstellungen; Symbol für Einträge aus Vorrat/Rezept.
8. Mengen (nachgezogen nach dem ersten Handytest, E11 geändert)
   - Stand: erledigt. Langes Drücken auf Vorschlag/Chip/„neu anlegen“ wählt die Menge vor dem Hinzufügen; „Menge“ im Hinweis danach und langes Drücken auf einen Eintrag öffnen denselben Dialog; Ergebnis steht in `shopping_item.note`, kein Schemawechsel. Die zuletzt gewählte Einheit je Artikel merkt sich jedes Gerät für sich (nicht synchronisiert). Nachgezogen: Der Dialog bei langem Drücken auf einen Eintrag ändert auch die Kategorie des Artikels (gilt für künftige Einträge) und nimmt den Eintrag von der Liste; nach links wischen entfernt ebenfalls. Entfernen setzt `state = 'removed'`, Rückgängig im Hinweis. Ein leeres Mengenfeld heißt beim Übernehmen „ohne Menge“.

⚠ Risiko: Sync-Randfälle. Gegenmaßnahme: Sync-Engine als reines TS-Modul mit Jest-Tests, die zwei simulierte Clients und einen simulierten Server gegeneinander laufen lassen; zusätzlich ein Integrationstest gegen lokale Supabase.

### M2 – Vorrat
- Geschäftsregeln (Abhaken → `available`, `low`/`empty` → Liste) als reine Funktionen mit Tests.
- MHD-Schnellwahl, „Läuft bald ab“-Banner.

Reihenfolge in kleinen Schritten, jeweils auf dem Handy testbar:
1. Vorratsübersicht (C1, C2, C6)
   - Stand: erledigt. Vorrat-Tab nach Lagerort gruppiert (Einträge ohne Lagerort am Ende), Status als Farbchip (da/knapp/leer), Tipp schaltet weiter, MHD wird angezeigt, falls gesetzt. Hinzufügen über die Schnell-Eingabe mit Vorschlägen: Status „da“, am Standard-Lagerort des Artikels; knappe/leere Einträge werden wieder „da“, unbekannte Artikel neu angelegt. Regeln in `src/domain/pantry.ts` mit Jest-Tests.
2. Vorrat ↔ Liste (C3): knapp/leer → automatisch auf die Liste, da → automatischen Eintrag entfernen, Hinweis mit Rückgängig, Wischen = leer, 🛒 bei Artikeln auf der Liste.
   - Stand: erledigt. Regel in `listEffectOfPantryStatus` (`src/domain/pantry.ts`); Status und Listeneintrag ändern sich in einer Transaktion, Rückgängig stellt beide exakt wieder her. Von Hand oder aus Rezepten angelegte Listeneinträge bleiben stehen, wenn der Artikel wieder da ist. Wischen nach links = leer (`react-native-gesture-handler`, war schon nativ eingebunden – kein neuer Build nötig).
3. Detailansicht per langem Drücken: Lagerort, MHD mit Schnellwahl, „nie automatisch auf die Liste“, „nicht im Vorrat führen“ (C3, C4).
   - Stand: erledigt. Lagerort je Eintrag (wird Standard, falls der Artikel noch keinen hat), MHD per Schnellwahl (+3 Tage, +1 Woche, +1 Monat) oder Eingabe („16.12.“, „16.12.27“) – bewusst ohne Kalender, der bräuchte ein natives Paket und damit einen neuen Build. „Nicht im Vorrat führen“ blendet nur aus (`track_in_pantry = false`), mit Rückgängig; erneutes Hinzufügen holt den Eintrag samt MHD zurück.
4. „Läuft bald ab“-Banner, abgelaufene markieren, Schwelle einstellbar; Suche, Gruppierung nach Status (C1, C4).
   - Stand: erledigt. Über der Liste ein Kasten „N Artikel laufen bald ab“ (abgelaufen und MHD in ≤ Schwelle, frühestes zuerst; Tipp öffnet die Detailansicht). Abgelaufene Einträge rot, bald ablaufende fett mit „morgen“/„in N Tagen“. Schwelle 1/3/7 Tage und Gruppierung (Lagerort/Status) sind Geräte-Einstellungen. Suche per Lupe neben dem Umschalter – bewusst getrennt von der Schnell-Eingabe, deren Vorschläge die Liste verdecken.
   - Nachgezogen (21.12.2026): Frische Ware verschimmelte unbemerkt, weil niemand für Gurke oder Petersilie ein MHD einträgt. Abhaken auf der Liste und „Zum Vorrat hinzufügen“ setzen jetzt für frisches Obst, Gemüse und Kräuter ein geschätztes MHD (`src/domain/shelfLife.ts`: Tage je Stichwort, Vergleich mit dem Wortende wie beim Kategorie-Raten; Werte aus Ratgebern von BMLUK, BZfE, Ökotest/Utopia, sonst vorsichtige Erfahrungswerte; Verarbeitetes wie „Tiefkühlspinat“ oder „Gehackte Tomaten“ ausgenommen). Ein Wiederkauf ersetzt das alte MHD, Rückgängig stellt es wieder her. Ohne Schemawechsel, per OTA. Später denkbar: Haltbarkeit je Artikel überschreiben. Benachrichtigung siehe V4 (MHD-Erinnerung).
   - „Damit kochen“ (21.12.2026): In „Zuerst verbrauchen“ zeigt ein Knopf „Damit kochen · N Rezepte“, welche Rezepte bald Ablaufendes verbrauchen – die mit den meisten solchen Zutaten zuerst, dann nach frühestem MHD; je Rezept „nutzt Basilikum, Gurke · 2 fehlen“. Antippen öffnet das Rezept. Ohne KI, über den Rezept-Abgleich (`recipesForExpiring` in `src/domain/recipes.ts`, Dialog `src/ui/CookWithDialog.tsx`). Rezepte, die noch nicht in der Sammlung sind, schlägt erst V3 (KI) vor.
5. Lagerorte verwalten, Hinweis „da“ in der Einkaufsliste (C5, C1).
   - Stand: erledigt. Einstellungen → Lagerorte: anlegen, umbenennen (Antippen), sortieren (Pfeile wie bei den Kategorien), löschen mit Rückfrage und Zahl der betroffenen Einträge. Löschen setzt `deleted_at`; Vorratseinträge dort werden „Ohne Lagerort“, Artikel verlieren ihn als Standard-Lagerort (eine Transaktion). Doppelte Namen werden abgelehnt (ohne Groß-/Kleinschreibung). In der Liste zeigt ein grünes „da“ Artikel, die laut Vorrat schon zuhause sind.

### M3 – Rezepte
- Formular mit Zutaten-Vorschlägen (Wiederverwendung aus M1), Schritte umsortierbar.
- Abgleich mit Vorrat und Auswahlblatt.
- Ohne Foto und Tags (A13); Tabellen und Sync gab es schon seit M0, keine Migration nötig.

Schritte:
1. Rezepte anlegen, bearbeiten, löschen; Übersicht mit Suche nach Titel (D1, D2 teilweise).
   - Stand: erledigt. Rezepte-Tab mit Suche und „Neues Rezept“; Ansicht mit Eckdaten, Zutaten (Menge, „optional“), nummerierten Schritten und Notizen; Bearbeiten und Löschen (mit Rückfrage, `deleted_at` auch für Zutaten und Schritte) oben rechts. Formular: Zutaten über dieselbe Eingabe mit Vorschlägen wie in der Liste („Hackfleisch 500 g“ → Artikel + Menge), unbekannte Zutaten werden beim Speichern als Artikel angelegt (Kategorie geraten); Schritte mit Pfeilen umsortieren; Rückfrage beim Verlassen mit ungespeicherten Änderungen. Speichern schreibt nur Geändertes (`diffRows` in `src/domain/recipes.ts`), damit gleichzeitiges Bearbeiten verschiedener Teile nicht kollidiert. Zutaten haben (noch) keine Pfeile – die Reihenfolge ist die der Eingabe.
2. Abgleich mit dem Vorrat: Ansicht zeigt je Zutat da/knapp/leer/unbekannt, Übersicht „Alles da“ bzw. „3 Zutaten fehlen“, Suche auch nach Zutat (D2).
   - Stand: erledigt. Ansicht: Ampel-Symbol je Zutat (da/knapp/leer wie im Vorrat, „?“ = nicht im Vorrat, Strich = Artikel wird nicht im Vorrat geführt), unter den Eckdaten „Alles da“ bzw. „2 fehlen · 3 da“. Übersicht: Kennzeichen „Alles da“ (grün) bzw. „N fehlen“ (gelb). Als fehlend zählen leer, knapp und unbekannt; optionale und nicht im Vorrat geführte Zutaten zählen nicht mit (`countAvailability` in `src/domain/recipes.ts`). Die Suche findet Rezepte auch über Zutatennamen. Neuer Hook `useLiveRows` (`src/db/live.ts`) lädt Abfragen mit Joins neu, wenn sich irgendeine beteiligte Tabelle ändert – Drizzles `useLiveQuery` hört nur auf die Haupttabelle; damit aktualisieren sich jetzt auch das „da“ in der Liste und das 🛒 im Vorrat sofort.
3. „Fehlende auf die Liste“ mit Auswahlblatt, Quelle Rezept, Spezifikation „Menge · Rezeptname“ (D3).
   - Stand: erledigt. Button „Fehlende auf die Liste“ unter den Zutaten öffnet ein Auswahlblatt mit allen Zutaten (Menge, Vorratsstatus, „steht auf der Liste“); vorausgewählt sind leere, knappe und nicht im Vorrat stehende Pflicht-Zutaten. Bestätigen setzt alles in einer Transaktion auf die Liste (`addIngredientsToList` in `src/db/recipes.ts`), danach Hinweis „N Artikel auf der Liste · Anzeigen“. Regel in `recipeListChange` (`src/domain/recipes.ts`): neu → Quelle Rezept; erledigt/entfernt → wieder offen mit Quelle Rezept; schon offen → Spezifikation anhängen (keine Doppelten, gleiche Spezifikation nicht zweimal). Stand ein Artikel nur automatisch vom Vorrat auf der Liste, wird die Quelle „Rezept“, damit „Vorrat wieder da“ ihn nicht wieder entfernt; von Hand angelegte behalten ihre Quelle. Bewusst ohne Rückgängig (Einträge lassen sich wie gewohnt wegwischen).
4. „Gekocht“ fragt, was jetzt knapp/leer ist (D4, S).
   - Stand: erledigt. Button „Gekocht“ am Ende der Rezeptansicht (nur, wenn mindestens eine Zutat im Vorrat steht) öffnet ein Blatt mit allen Zutaten aus dem Vorrat; je Zutat „knapp“ oder „leer“ wählbar, nichts vorausgewählt, erneutes Tippen hebt die Wahl auf. Gespeichert werden nur echte Änderungen (`cookedStatusChanges` in `src/domain/recipes.ts`), alle in einer Transaktion über dieselbe Regel wie im Vorrat-Tab – knapp/leer setzt den Artikel also automatisch auf die Liste (C3). Danach Hinweis „N Zutaten im Vorrat aktualisiert · Rückgängig“; Rückgängig stellt Vorrat und Liste wieder her (`changePantryStatuses` / `undoPantryChanges` in `src/db/pantry.ts`). Zutaten, die nicht im Vorrat stehen, bietet das Blatt nicht an. Es wird nicht protokolliert, wann ein Rezept gekocht wurde.

### M3b – Rezept-Import aus Text (ohne KI, vorgezogen aus V3)
Unsere Rezepte kommen vor allem aus Instagram (Rezept steht in der Beschreibung) und aus ChatGPT/Claude. Beides ist Text – deshalb zuerst ein Import aus Text ohne KI: offline, kostenlos, ohne Backend. Was der Parser nicht sauber erkennt, korrigiert man im Formular; robuste Erkennung chaotischer Texte übernimmt später K3 mit KI (V3).

Schritte:
1. „Aus Text einfügen“ im Formular „Neues Rezept“: Text einfügen → Parser erkennt Titel, Portionen, Zeit, Zutaten (Menge + Artikel, abgeglichen mit dem Katalog) und Schritte → vorausgefülltes Formular zum Prüfen und Speichern. Kommt per OTA.
   - Stand: erledigt. Button „Aus Text einfügen“ oben im Formular, solange ein neues Rezept leer ist; Blatt mit Textfeld und Tipp für ChatGPT/Claude. Parser in `src/domain/recipeText.ts` (`parseRecipeText`): entfernt Markdown, Emojis (auch Zahlen-Emojis als Schrittnummern), Hashtags; erkennt Abschnitte an „Zutaten“, „Zubereitung“/„So geht’s“, „Tipp“; Portionen und Zeit aus kurzen Zeilen (Gesamtzeit vor Summe der Einzelzeiten); ohne Überschriften sind Zeilen mit Menge oder Aufzählungszeichen Zutaten und nummerierte Zeilen Schritte; Fließtext nach der Zutatenliste wird Zubereitung; der erste Link kommt als „Quelle: …“ in die Notizen. Zutatenzeilen (`parseIngredientLine`): Menge mit Einheit vorn oder hinten („200 g Mehl“, „Mehl: 200 g“, „½ Bund“, „2–3 EL“, „etwas“), Zusätze in Klammern/nach Komma und „nach Belieben“ wandern in die Menge, „optional“ wird zum Schalter, „Salz und Pfeffer“ wird zu zwei Zutaten. Zuordnung zum Katalog (`resolveIngredient`): Einzahl/Mehrzahl („Zwiebeln“ ↔ „Zwiebel“), „Knoblauchzehen“ → Knoblauch, beschreibende Wörter („frische“, „getrockneter“) wandern in die Menge – auch bei neuen Artikeln, damit der Katalog sauber bleibt. Doppelte Zutaten werden zusammengefasst („1 + 2“). Im Formular tragen Zutaten, die beim Speichern neu angelegt würden, den Hinweis „neu“; über dem Formular steht, was erkannt wurde und welche Artikel neu wären.
   - Praxistest: Bei echten Rezepten (z. B. Portionen „für 4 Erwachsene und 2 Kinder“, Schritte mit eigener Überschrift, „geriebener Gouda oder Mozzarella“) stößt der regelbasierte Parser schnell an Grenzen, und ob „Hähnchenbrustfilet“ der Katalogartikel „Hähnchenbrust“ ist, kann er kaum entscheiden. Deshalb Schritt 2 mit KI vorgezogen; der Parser bleibt als Rückfall ohne Netz.
2. KI-Import (vorgezogen aus V3, erster KI-Baustein): „Aus Text einfügen“ schickt den Text und die Artikelnamen des Katalogs an die Edge Function `recipe-import`; Google Gemini (Flash-Lite) liefert einen strukturierten Entwurf mit Zuordnung zu vorhandenen Artikeln. Die App füllt daraus das Formular – gespeichert wird erst nach Prüfung. Ohne Netz oder bei Fehlern greift der Parser aus Schritt 1. Kommt per OTA (kein neuer Build), braucht einmalig die Abrechnung im Google-Cloud-Projekt (Budget-Warnung) und das Secret `GEMINI_API_KEY` in Supabase.
   - Stand: erledigt (16.12.2026): Secret `GEMINI_API_KEY` gesetzt, Funktion in der Cloud veröffentlicht, App per OTA. Test: Nudelauflauf-Rezept (Portionen „4 Erwachsene und 2 Kinder“, Schritte mit Überschrift) in ~4 s korrekt erkannt, alle Zutaten den Katalogartikeln zugeordnet („Hähnchenbrustfilet“ → Hähnchenbrust, „Hühnerbrühe“ → Brühe); im Emulator auch Fließtext ohne Überschriften. Edge Function `supabase/functions/recipe-import` (Gemini 3.5 Flash-Lite über die Interactions API, strukturierte Ausgabe per JSON-Schema, wenig Nachdenken, `store: false`, Prompt in `prompt.ts`; zuerst mit Claude gebaut, dann auf Gemini umgestellt, damit alles im privaten Google-Konto bleibt): Text ≤ 20 000 Zeichen, nur angemeldete Nutzer; fehlender Key → 503. App: `src/lib/ai.ts` ruft die Funktion (60 s Zeitlimit), `src/domain/recipeImport.ts` prüft die Antwort und bringt sie in die Form des Parsers, danach ordnet `draftFromParsed` dem Katalog zu. Blatt zeigt „Rezept wird erkannt …“; bei Fehlern einfache Erkennung mit Hinweis im Formular – im Emulator geprüft. FastAPI-Gerüst (`backend/`) entfernt, CI prüft die Edge Functions mit Deno.
   - Übersetzung (16.12.2026): Englische Rezepte werden vollständig übersetzt, US-Einheiten metrisch umgerechnet (Original in Klammern), Zutaten erst nach dem Übersetzen dem Katalog zugeordnet („heavy cream“ → Sahne).
   - Einkaufsliste aus Text (18.12.2026): Klemmbrett-Knopf neben dem Einkaufsmodus öffnet „Einkaufsliste aus Text“ (WhatsApp, Notizen, ChatGPT-Wochenplan). Dieselbe Edge Function mit `kind: 'list'` (eigene Anweisung und Schema: nur Einkaufbares, Überschriften/Gerichte/„haben wir noch“ weg, Doppeltes zusammengefasst, übersetzt und metrisch); ohne Netz Parser `parseListText` (`src/domain/listImport.ts`: Zeilen, Komma-Listen, Abhak-Kästchen, „2x“). Danach Vorschau mit Haken („neuer Artikel“, „steht schon drauf“); erst die Auswahl kommt in einer Transaktion auf die Liste (`addImportedToList`), bei offenen Einträgen wird die Menge ergänzt. Im Emulator mit KI und mit Rückfall geprüft. „Rückgängig“ im Hinweis danach (19.12.2026, `undoImport`): neue Einträge → entfernt, alle anderen → Stand von vorher; seitdem geänderte Einträge bleiben, neu angelegte Katalogartikel auch.
   - Kachel-Ansicht der Einkaufsliste (19.12.2026): Standard sind Kacheln (3 Spalten, im Einkaufsmodus 2 große), umschaltbar auf eine kompakte Liste (Menge in derselben Zeile) in den Einstellungen (`useShoppingView`, nur auf dem Gerät). Kachel antippen = abhaken, lange drücken = Menge/Kategorie/Von der Liste nehmen; Wischen nur in der Liste.
   - Design „Bunt nach Bereich“ (19.12.2026): eigenes Material-3-Theme in `src/ui/theme.ts` (neutrales Grau, Orange als Akzent, hell/dunkel); Kacheln und Bereichsüberschriften färben sich nach der Position der Kategorie im Laden (`src/ui/categoryPalette.ts`, 8 Farben, danach von vorn), Einträge ohne Bereich bleiben neutral.
3. Android-Teilen: Text (oder Link) aus Instagram, ChatGPT, Claude per Teilen-Menü direkt an die App schicken; Link als Quelle (`source_url`) speichern. Braucht ein natives Modul (`expo-share-intent`) und damit einen neuen Build.
   - Stand: umgesetzt (19.12.2026), braucht den neuen Build. „Teilen“ → „Küchenzettel“ (nur Text/Links, `expo-share-intent` 9 mit `androidIntentFilters: ["text/plain"]` – `text/*` würde auch HTML/CSV als Datei durchreichen, woran das Modul abstürzen kann, iOS aus). Ein Dialog (`src/ui/ShareDialog.tsx`, erst sichtbar mit Anmeldung und Haushalt) fragt „Als Rezept“ oder „Auf die Liste“; der Inhalt geht über `src/lib/pendingShare.ts` an das neue Rezeptformular bzw. den Listen-Tab, wo das bekannte Import-Blatt ihn sofort erkennt (KI, ohne Netz Parser). Nur ein Link (typisch Instagram) → neues Rezept mit „Quelle: …“ in den Notizen und leerem Import-Blatt zum Einfügen der Beschreibung; Links liest die App (noch) nicht. Die Quelle steht weiter in den Notizen statt in `source_url` – das Formular kennt das Feld nicht, ein eigenes Feld lohnt erst mit Link-Import (V3). Bereinigung in `src/domain/sharedText.ts` (Betreff voranstellen, erster Link, „nur Link“).
   - Screenshots teilen (20.12.2026), braucht den neuen Build: Instagram schickt beim Teilen eines Posts nur den Link, daher nimmt die App jetzt auch Bilder an (`androidIntentFilters` zusätzlich `image/*`; gelesen werden PNG, JPEG, WebP, HEIC/HEIF bis ≈ 4,5 MB). Das Bild geht als Base64 an dieselbe Edge Function `recipe-import` (Feld `image`, Gemini liest es; Grenzen `MAX_IMAGE_BASE64` und Formatliste in `prompt.ts`), für Rezept wie Liste. Das Import-Blatt zeigt das Bild und startet sofort; ohne KI oder ohne Treffer wechselt es zur Texteingabe (Weg ohne KI). Bild lesen über `expo-file-system` (`src/lib/sharedImage.ts`). Damit ist ein Teil von „Import aus Foto“ (V3) vorgezogen.

### M4 – Umstieg
- Kein Bring-Import (entschieden): Wir starten mit den Startdaten und tragen die aktuelle Liste einmal von Hand ein.
- 1–2 Wochen Parallelbetrieb, Liste mit Ärgernissen sammeln und abarbeiten.
- Release vorbereitet: `expo-updates` mit `runtimeVersion`-Richtlinie `fingerprint`; Release-Build lokal im Emulator geprüft. Supabase-Cloud-Projekt (Frankfurt) mit allen Migrationen angelegt, Anmeldung per Google eingerichtet (Google-Cloud-Projekt im Testmodus, beide Konten als Testnutzer). EAS-Projekt eingerichtet, erster Produktions-Build (APK, Kanal `production`) auf beiden Handys installiert; Google-Anmeldung und Sync zwischen beiden Geräten bestätigt (Anleitung im README, Abschnitt Deployment). Damit beginnt der Parallelbetrieb.
- Nächtliches Backup eingerichtet: Workflow `backup.yml`, `supabase db dump` mit age verschlüsselt als GitHub-Actions-Artefakt (30 Tage), siehe README, Abschnitt „Backup“. Wiederherstellen erprobt (16.12.2026): Backup vom 15.12. entschlüsselt und ohne Fehler in eine Wegwerf-Datenbank eingespielt; alle Tabellen mit plausiblen Zeilenzahlen, RLS auf allen Tabellen, Policies und Funktionen vorhanden. Anleitung für die Probe im README.
- Sentry (Free Tier) für Absturzberichte einbinden.
- Sicherheit (16.12.2026): Ein unbekanntes Konto hatte sich über die offene Registrierung angelegt (ohne Daten, gelöscht). Registrierung in der Cloud seither aus – neue Mitglieder: Registrierung kurz einschalten, anmelden lassen, wieder aus. CI prüft mit CodeQL, `npm audit` und Dependabot; vor Commits an sicherheitsrelevanten Stellen prüft der Sub-Agent `security-reviewer` (siehe CLAUDE.md). `recipe-import` begrenzt Body, Namenslänge und Ausgabe-Tokens.
  - Offen: **Einladungscodes absichern.** Heute 6 Hex-Zeichen (≈ 16,7 Mio. Möglichkeiten), 48 h gültig, `redeem_invitation` ohne Begrenzung der Fehlversuche – solange ein Code offen ist, ließe er sich mit einem Konto durchprobieren. Vorschlag: längere Codes (z. B. 8–10 Zeichen ohne verwechselbare Zeichen), kürzere Gültigkeit (z. B. 30 min), Sperre nach wenigen Fehlversuchen je Nutzer; neue Migration mit pgTAP-Test. Dringlichkeit gering, solange die Registrierung aus ist.

### V2 – Essensplanung
Entwurf (20.12.2026): vierter Tab „Plan“ mit 7 Tagen ab heute (Mittag/Abend, wochenweise blättern), Rezept oder Freitext je Mahlzeit, langes Drücken für Reste/Verschieben/Entfernen, „Einplanen“ in der Rezeptansicht, oben „Fehlendes für die Woche“ (dasselbe Auswahlblatt wie beim Rezept, Spezifikationen je Rezept angehängt). Alles per OTA, kein neuer Build.

Schritte:
1. Tabelle `meal_plan_entry` in Supabase und lokal, Sync, Tests.
   - Stand: erledigt (20.12.2026). Migration `…_meal_plan_entry.sql` (RLS, Realtime, Sync-Trigger, Prüfregeln: Inhalt nötig, nur `lunch`/`dinner`, keine Reste von sich selbst; `sync_push` kennt die Tabelle), pgTAP-Test `meal_plan.test.sql` (prüft auch, dass jede Tabelle mit `household_id` in Realtime ist). Lokal Drizzle-Tabelle, in `syncedTables` und `PULL_ORDER`. Für Nutzer noch nichts sichtbar. ⚠ Die Cloud-Migration muss vor dem OTA eingespielt sein, sonst scheitert der Pull der neuen Tabelle.
2. Plan-Tab: Woche anzeigen, Rezept/Freitext eintragen, entfernen, verschieben; „Einplanen“ in der Rezeptansicht.
   - Stand: erledigt (20.12.2026), Cloud-Migration eingespielt. Tab „Plan“ (Tageskarten, heute orange, ‹ › blättert wochenweise), „+“ je Mahlzeit sucht Rezepte (mit „N fehlen“) oder trägt Freitext ein, antippen öffnet das Rezept, lange drücken bietet Verschieben/Entfernen (mit Rückgängig). Rezeptansicht: Kalender-Symbol oben plant für einen der nächsten 14 Tage ein. Datumslogik in `domain/mealPlan.ts` mit Tests. Dazu umschaltbar eine Kalenderansicht (Wochenraster, je Tag eine Zeile mit Mittag/Abend als Spalten, pro Gerät gemerkt).
3. Reste einplanen.
   - Stand: erledigt (20.12.2026). Aktionsmenü eines Eintrags → „Reste einplanen“: Vorschlag Folgetag zur selben Mahlzeit, nur Zeitpunkte nach dem Kochen; Anzeige „Reste: …“ ohne Fehlt-Hinweis. Entfernen des Kochtermins nimmt seine Reste mit (Rückgängig holt beide zurück). Regeln in `domain/mealPlan.ts` mit Tests. Keine Migration nötig (`leftovers_of_id` gibt es seit Schritt 1).
4. „Fehlendes für die Woche“.
   - Stand: erledigt (20.12.2026). Einkaufswagen oben im Plan: Zutaten der geplanten Rezepte der angezeigten Woche ab heute (ohne Reste, Freitext, gelöschte Rezepte; mehrfach geplante Rezepte einmal) im bekannten Auswahlblatt, eine Zeile je Artikel mit den Spezifikationen aller Rezepte. Auf der Liste hängen sie sich wie bei „Rezept → Liste“ an („2 · Nudelauflauf; 1 · Linsencurry“). Regeln in `domain/mealPlan.ts` mit Tests.
   - Nachtrag (20.12.2026): Portionen anpassen. Regler im Rezept rechnet die Mengen um (nur die Zahl am Anfang, Brüche bleiben Brüche, gerundet wie beim Abmessen; das Rezept selbst bleibt unverändert); „Fehlende auf die Liste“ übernimmt die umgerechneten Mengen. Im Plan „Portionen“ je Eintrag („Lasagne · 6 P.“), „Fehlendes für die Woche“ rechnet damit um. Regeln in `domain/servings.ts` mit Tests.

### Redesign „Salbeigrün & Graphit“ (eingeschoben)
Neues Erscheinungsbild nach einem Mockup-Vorschlag; Briefing, Entscheidungen (E1–E7) und Arbeitspakete in `docs/redesign.md`. Nur Oberfläche: kein Schemawechsel, keine neue Geschäftslogik, keine neuen Bibliotheken. Je Paket Screenshots hell/dunkel im Emulator, Freigabe auf dem Handy, dann OTA.

- Stand: erledigt (21.12.2026). R0 Designsystem (Tokens in `src/ui/theme.ts`, gedämpfte Bereichsfarben, Kontrast als Jest-Test ≥ 4,5 : 1), R1 Navigation und Rahmen, R2 Einkaufsliste, R3 Vorrat (Kennzahlen, „Zuerst verbrauchen“), R4 Rezepte, R5 Plan (Wochenleiste, „Fehlendes für die Woche“ als breiter Knopf), R6 Dialoge und Einstellungen; R7 entfiel (Schnellwahl gab es schon). Alles per OTA.
- Offen: E4 (Wochenleiste im Plan) ist ein Versuch – auf dem Handy beurteilen, behalten oder zurückbauen.
- Neues App-Symbol (Einkaufswagen mit Gabel auf Petrol, adaptives Android-Symbol mit Monochrom-Variante). Ändert die Runtime-Version (Fingerprint), kam deshalb mit einem neuen Build (versionCode 5, 21.12.2026) statt per OTA; Startbildschirm unverändert. Seit diesem Build hält eine `.easignore` den Upload zu EAS klein (≈ 3 MB statt ≈ 1,2 GB, der lokale `app/android`-Ordner wurde mitgeschickt).

### V3 – KI
- ⚠ Prompt-Qualität (Vorschläge, die wirklich passen) und Zuordnung erkannter Zutaten zu Katalogartikeln brauchen Iterationen.
- ⚠ Vorrat per Foto ist fachlich die unsicherste Funktion (verdeckte Artikel, Packungen ohne Aufschrift) – bewusst als letzter Schritt in V3, mit Erwartung „Hilfe beim Erfassen“, nicht „Inventur“.
- KI läuft über **Supabase Edge Functions** (entschieden 16.12.2026, statt FastAPI auf Cloud Run): keine zweite Plattform, Anmeldung und Haushaltszugehörigkeit prüft Supabase, KI-Key als Supabase-Secret, TypeScript wie die App. Eigenes Backend erst, falls eine Aufgabe die Grenzen sprengt (150 s Laufzeit, 256 MB). Grundlage entsteht mit M3b Schritt 2 (`recipe-import`).
- KI-Anbieter: Google Gemini über das private Google-Cloud-Projekt `kuechenzettel` (entschieden 16.12.2026 – kein weiteres Konto nötig). Abrechnung aktiv (Pflicht für Nutzer in der EU), Budget-Warnung 5 €/Monat. Modell je Aufgabe: Flash-Lite für Text (Import, Kategorien), größere Flash-Modelle für Vorschläge und Fotos, wenn Flash-Lite nicht reicht.
- Reihenfolge-Vorschlag: Profil → Vorschläge → Link-Import → Foto-Import → Vorrat per Foto. Rezeptbilder (K6) sind unabhängig davon und können jederzeit dazwischen.
- Rezeptbilder (K6, aufgenommen 21.12.2026), ca. 2–3 Abende:
  1. Speicher: Supabase-Storage-Bucket je Haushalt mit RLS (Migration + pgTAP-Test), Spalte `image_path` am Rezept, Bilder als WebP (~100–200 KB, 100 Rezepte ≈ 20 MB, Gratis-Tarif 1 GB). Zwischenspeicher auf dem Gerät, damit Bilder offline erscheinen.
  2. Ohne KI: eigenes Foto (Kamera/Galerie) – das Gerüst, auf dem der KI-Weg aufsetzt.
  3. Mit KI: Edge Function `recipe-image` (nach dem Vorbild von `recipe-import`), Bild aus Titel und Zutaten, Vorschau → „Übernehmen“/„Neu erzeugen“.
  - Kosten (Stand Ende Nov. 2026, laut Vergleichsseiten – vor dem Einbau mit Googles Preisseite gegenprüfen): Gemini 3.1 Flash Lite Image ca. 0,034 $, Flash Image ca. 0,067 $ je Bild (1024 px), Batch zum halben Preis. 100 Rezepte ≈ 3–7 $ einmalig, danach wenige Cent je neuem Rezept; jedes „Neu erzeugen“ kostet erneut. Imagen 4 und Gemini 2.5 Flash Image werden abgeschaltet.

### V4 – Komfort
- ⚠ Widget ist nativer Code (über Config-Plugin) und das aufwändigste Komfortthema.
- MHD-Benachrichtigungen lokal sind günstig (1 Abend), Barcode mittel (2 Abende), Push „Liste geändert“ mittel (1–2 Abende).
- MHD-Erinnerung (Z2) – Stand: umgesetzt (21.12.2026), braucht einen neuen Build (`expo-notifications`). Einstellungen → „Erinnerung ans MHD“ (pro Gerät, Standard aus; beim Einschalten fragt Android nach der Erlaubnis) mit Uhrzeit 8/12/18 Uhr. Je Vorratseintrag eine Erinnerung am Tag vor dem MHD, sonst am MHD selbst; Abgelaufenes und leere Einträge nicht; Artikel desselben Tages in einer Benachrichtigung („Basilikum (morgen), Milch (heute)“). Antippen öffnet den Vorrat. Geplant wird lokal für 14 Tage (`planExpiryReminders` in `src/domain/expiryReminders.ts`, `src/lib/expiryNotifications.ts`), neu bei jeder Vorratsänderung – auch durch den Abgleich – und beim Öffnen der App; wer die App tagelang nicht öffnet, bekommt den zuletzt geplanten Stand. An wen schon erinnert wurde (Eintrag + MHD), merkt sich das Gerät – kein zweites „heute“ nach dem „morgen“; ein geändertes MHD erinnert neu. Zustellung „bestEffort“: Android stellt innerhalb von bis zu einer Stunde nach der gewählten Uhrzeit zu, dafür keine Sonderberechtigung für genaue Wecker. Im Emulator über zwei simulierte Tage geprüft (Uhr vorgestellt).

## Was bewusst nicht auf der Roadmap steht
iOS, Play-Store-Veröffentlichung, exakte Mengen, Nährwerte, Preise/Angebote (siehe Nicht-Ziele).
