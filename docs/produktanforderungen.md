# Produktanforderungen – Küchenzettel

> App-Name: **Küchenzettel** (bestätigt). Anforderungen aus der Konzeptphase, bei Änderungen nachgeführt; was fertig ist, steht in `roadmap.md`. Die Statuswerte da/knapp/leer sind Oberflächenbegriffe; im Code heißen sie `available`/`low`/`empty` (siehe `datenmodell.md`).

## 1. Produktvision

Eine private Android-App für genau einen Haushalt (zwei Personen), die **Einkaufsliste, Vorrat und Rezepte** verbindet und „Bring“ vollständig ersetzt. Leitgedanke: *Im Laden wissen, was zuhause fehlt – zuhause wissen, was weg muss – und vom Rezept mit einem Tipp zur Liste.*

### Erfolgskriterien MVP

- Wir nutzen Bring vier Wochen lang nicht mehr und vermissen nichts Wesentliches.
- Ein Artikel ist in **≤ 3 Sekunden** auf der Liste (Tippen, Vorschlag antippen, fertig).
- Änderungen erscheinen auf dem anderen Gerät bei Netz in **≤ 2 Sekunden**.
- Im Laden ohne Netz funktioniert Abhaken und Hinzufügen ohne Fehlermeldung; nach Wiederverbindung ist alles synchron, nichts geht verloren.

### Begriffe

| Begriff | Bedeutung |
|---|---|
| **Artikel** | Ein Produkt aus dem Haushaltskatalog, z. B. „Milch“. Einmal angelegt, wird er in Liste, Vorrat und Rezepten wiederverwendet. |
| **Kategorie** | Ladenbereich, z. B. „Obst & Gemüse“, „Kühlregal“. Bestimmt die Sortierung der Einkaufsliste. |
| **Lagerort** | Ort zuhause, z. B. Kühlschrank, Vorratsschrank, Gefrierfach. |
| **Vorratsstatus** | `da` / `knapp` / `leer` – bewusst ohne Mengen. |
| **MHD** | Mindesthaltbarkeitsdatum, optional. |
| **Spezifikation** | Freitext-Zusatz an einem Listeneintrag, z. B. „2 Stück“, „Bio“, „für Kuchen“. |

---

## 2. MVP – User Stories

Priorität: **M** = Muss (sonst kein Bring-Ersatz), **S** = Soll (MVP, aber verschiebbar).

### Epic A – Konto & Haushalt

**A1 (M) Anmelden**
*Als Nutzer möchte ich mich einmalig anmelden und danach angemeldet bleiben, damit ich die App ohne Hürde öffnen kann.*
- [ ] Anmeldung per E-Mail-Magic-Link oder Google-Konto (siehe offene Fragen).
- [ ] Die Sitzung bleibt dauerhaft erhalten; Token-Erneuerung läuft im Hintergrund.
- [ ] Ohne Netz startet die App mit den lokal gespeicherten Daten, auch wenn das Token abgelaufen ist.

**A2 (M) Haushalt teilen**
*Als Erstnutzer möchte ich die zweite Person in den Haushalt einladen, damit wir dieselben Daten sehen.*
- [ ] Beim ersten Start wählt man: neuen Haushalt anlegen (Name vorbelegt mit „Unser Haushalt“) oder mit Einladungscode beitreten. (Nicht automatisch anlegen – sonst hätte die zweite Person einen leeren Haushalt, bevor sie den Code eingibt.)
- [ ] Ich kann einen Einladungscode (6 Zeichen, 48 h gültig) erzeugen.
- [ ] Wer den Code eingibt, wird Mitglied und sieht sofort alle Daten.
- [ ] Ein Nutzer gehört genau einem Haushalt an (im MVP).

**A3 (M) Startdaten** – wird Muss, weil es keinen Bring-Import gibt
*Als neuer Haushalt möchte ich sinnvolle Kategorien, Lagerorte und typische Artikel vorbefüllt bekommen, damit ich nicht bei null beginne.*
- [ ] Ca. 12 Kategorien in typischer Supermarkt-Reihenfolge, 4 Lagerorte, ca. 150 gängige Artikel mit Kategorie und Standard-Lagerort.
- [ ] Alles ist danach frei editierbar.

### Epic B – Einkaufsliste

**B1 (M) Artikel schnell hinzufügen**
*Als Nutzer möchte ich Artikel mit wenigen Tastendrücken hinzufügen, damit die Liste so bequem ist wie in Bring.*
- [ ] Ein Eingabefeld ist auf dem Listen-Screen immer sichtbar.
- [ ] Ab dem ersten Buchstaben erscheinen Vorschläge aus dem Katalog (Präfix- und Teilwortsuche, unscharf: „Tomte“ → „Tomaten“), sortiert nach Kaufhäufigkeit.
- [ ] Ein Tipp auf einen Vorschlag fügt ihn hinzu; das Feld bleibt fokussiert für den nächsten Artikel.
- [ ] Unbekannter Begriff + Enter legt einen neuen Artikel an; die Kategorie wird geraten (Stichwortliste) oder fällt auf „Sonstiges“, ist nachträglich änderbar und wird gemerkt.
- [ ] Eingabe „Milch 2 l“ o. ä.: Alles nach dem erkannten Artikelnamen wird zur Spezifikation (S).
- [ ] Steht der Artikel schon offen auf der Liste, wird er nicht doppelt angelegt; es erscheint ein kurzer Hinweis.
- [ ] Langes Drücken auf einen Vorschlag, einen Chip oder „… neu anlegen“ öffnet erst den Mengen-Dialog und fügt dann mit Menge hinzu. Alternativ bietet nach dem Hinzufügen der Hinweis „Menge“ an (optional). Im Mengen-Dialog: Einheit wählen (Stück, g, kg, ml, l, Packung), Schnellwahl antippen oder eigene Zahl eingeben. Vorgeschlagen wird die zuletzt für den Artikel gewählte Einheit, beim ersten Mal geraten aus Artikelname und Kategorie (Getränke → l, Fleisch → g, sonst Stück). Die Menge steht in der Spezifikation („500 g“), Freitext daneben bleibt möglich.

**B2 (M) Liste nach Ladenbereichen**
*Als Einkäufer möchte ich die Liste nach Ladenbereichen gruppiert sehen, damit ich den Laden einmal durchlaufen kann.*
- [ ] Offene Einträge sind nach Kategorie gruppiert, in der Reihenfolge der Kategorien.
- [ ] Die Kategorie-Reihenfolge ist änderbar (Einstellungen → Kategorien, Pfeile hoch/runter; Drag & Drop bewusst nicht – bräuchte zwei native Bibliotheken und einen neuen Development-Build).
- [ ] Innerhalb der Kategorie alphabetisch.

**B3 (M) Abhaken**
*Als Einkäufer möchte ich Artikel mit einem Tipp abhaken, damit ich im Laden den Überblick behalte.*
- [ ] Ein Tipp hakt ab; der Eintrag wandert sichtbar in den Bereich „Zuletzt gekauft“ (eingeklappt).
- [ ] Rückgängig über Snackbar (5 s) oder durch erneutes Antippen in „Zuletzt gekauft“ (bis 15 min nach dem Abhaken auf demselben Gerät; danach heißt Antippen „wieder auf die Liste“, der Kauf bleibt).
- [ ] Abhaken funktioniert offline ohne Verzögerung.

**B4 (M) Abhaken aktualisiert Vorrat**
*Als Nutzer möchte ich, dass gekaufte Artikel im Vorrat auf „da“ gesetzt werden, damit ich den Vorrat nicht doppelt pflegen muss.*
- [ ] Beim Abhaken wird der Vorratseintrag des Artikels auf `da` gesetzt; existiert keiner, wird einer am Standard-Lagerort angelegt.
- [ ] Wird das Abhaken rückgängig gemacht, wird auch der vorherige Vorratsstatus wiederhergestellt.
- [ ] Artikel können als „nicht im Vorrat führen“ markiert werden (z. B. Geschenkpapier); dann passiert nichts.

**B5 (M) Zuletzt gekaufte Artikel**
*Als Nutzer möchte ich kürzlich gekaufte Artikel mit einem Tipp wieder hinzufügen.*
- [ ] Unter der offenen Liste: Abschnitt „Zuletzt gekauft“ (letzte 30 Tage, neueste zuerst).
- [ ] Ein Tipp setzt den Eintrag wieder auf offen.
- [ ] Bei leerem Eingabefeld zeigt die Vorschlagsleiste die häufigsten Artikel, die gerade nicht auf der Liste stehen.

**B6 (M) Echtzeit-Sync**
*Als Paar möchten wir Änderungen sofort auf beiden Geräten sehen.*
- [ ] Hinzufügen, Abhaken, Bearbeiten, Löschen erscheinen bei Netz in ≤ 2 s auf dem anderen Gerät.
- [ ] Die App zeigt dezent an, ob sie offline ist und ob noch Änderungen ausstehen.

**B7 (M) Offline & Konflikte**
*Als Einkäufer im Laden mit schlechtem Netz möchte ich ohne Einschränkung weiterarbeiten.*
- [ ] Alle Listenaktionen funktionieren offline und werden später automatisch übertragen.
- [ ] Hakt eine Person offline ab, während die andere online die Spezifikation ändert, bleiben beide Änderungen erhalten (Konflikt pro Feld, nicht pro Datensatz).
- [ ] Fügen beide offline denselben Artikel hinzu, steht er danach nur einmal auf der Liste.
- [ ] Löscht eine Person einen Eintrag, den die andere offline abhakt, geht die Kaufinformation nicht verloren: Der Kauf wird protokolliert und der Vorrat steht auf „da“, egal welche Änderung zuletzt ankommt.

**B8 (S) Einträge bearbeiten**
- [ ] Langes Drücken öffnet: Menge und Spezifikation (Mengen-Dialog aus B1). Kategorie des Artikels und Löschen folgen.
- [ ] Wischen nach links löscht (mit Rückgängig).

**B9 (S) Wer hat was hinzugefügt**
- [ ] Dezenter Farbpunkt in der Farbe der Person zeigt, wer den Eintrag hinzugefügt hat; ein Symbol zeigt, ob er aus Vorrat oder Rezept stammt.
- [ ] In den Einstellungen abschaltbar.

**B10 (M) Einkaufsmodus**
*Als Einkäufer möchte ich im Laden eine Ansicht, die sich mit einer Hand bequem bedienen lässt.*
- [ ] Schalter oben in der Liste aktiviert den Einkaufsmodus.
- [ ] Display bleibt an (`expo-keep-awake`), Zeilen sind größer, das Eingabefeld ist eingeklappt (per Tipp aufklappbar).
- [ ] Der Modus endet beim Verlassen der Liste oder per Schalter.

### Epic C – Vorrat

**C1 (M) Vorratsübersicht**
*Als Nutzer möchte ich sehen, was zuhause da ist, damit ich im Laden richtig entscheide.*
- [ ] Liste aller Vorratseinträge, gruppiert nach Lagerort (umschaltbar: nach Status).
- [ ] Jeder Eintrag zeigt Name, Status als Farbchip (da = grün, knapp = gelb, leer = rot/grau) und ggf. MHD.
- [ ] Suche/Filter über dem Vorrat; die Kennzahlen „geführt“, „MHD-Warnungen“ und „knapp/leer“ filtern die Liste beim Antippen.
- [ ] Auch von der Einkaufsliste aus ist der Vorratsstatus sichtbar (z. B. Hinweis „da“ bei Artikeln, die schon im Vorrat sind).

**C2 (M) Status ändern**
*Als Nutzer möchte ich den Status mit einem Tipp ändern.*
- [ ] Tipp auf den Chip schaltet `da → knapp → leer → da`.
- [ ] Wischen setzt direkt auf `leer`.
- [ ] Offline-fähig wie die Einkaufsliste.

**C3 (M) Automatisch auf die Liste**
*Als Nutzer möchte ich, dass knappe und leere Artikel automatisch auf der Einkaufsliste landen.*
- [ ] Wechsel auf `knapp` oder `leer` legt einen offenen Listeneintrag an (Quelle „Vorrat“), sofern keiner offen ist.
- [ ] Wechsel zurück auf `da` entfernt einen automatisch angelegten, noch offenen Eintrag wieder; manuell angelegte bleiben.
- [x] Pro Artikel abschaltbar („Nicht nachkaufen“, z. B. Rinderfilet): direkt im Hinweis nach dem Statuswechsel oder in der Detailansicht. Ein automatisch angelegter Listeneintrag verschwindet dabei; Aufgebrauchtes blendet der Vorrat aus, bis es wieder gekauft wird (die Suche findet es). (S)

**C4 (M) MHD und „läuft bald ab“**
*Als Nutzer möchte ich ein MHD hinterlegen und sehen, was bald abläuft.*
- [ ] Optionales MHD per Datumsauswahl mit Schnellwahl (+3 Tage, +1 Woche, +1 Monat).
- [ ] Übersicht „Läuft bald ab“: alle Einträge mit MHD in ≤ 3 Tagen oder abgelaufen, sortiert nach Datum; Schwelle einstellbar. Leere Einträge zählen nicht (nichts mehr da).
- [ ] Abgelaufene Einträge sind deutlich markiert.
- [x] Nach erneutem Kauf (Abhaken, Kassenbon, Auffüllen im Vorrat) wird das alte MHD gelöscht bzw. bei frischer Ware neu geschätzt; Rückgängig beim Abhaken stellt es wieder her. Beim Wechsel auf `leer` bleibt es gespeichert, löst aber keinen Hinweis mehr aus (S).
- [x] Frisches Obst, Gemüse und Kräuter bekommen beim Kauf (Abhaken, „Zum Vorrat hinzufügen“) ein geschätztes MHD aus Erfahrungswerten, damit sie ohne Eingabe unter „Zuerst verbrauchen“ erscheinen; änderbar wie jedes MHD.

**C5 (M) Lagerorte**
- [ ] Lagerorte anlegen, umbenennen, sortieren, löschen (Einträge werden dann „Ohne Lagerort“).
- [ ] Jeder Artikel hat einen Standard-Lagerort; ein Vorratseintrag kann abweichen.

**C6 (M) Artikel zum Vorrat hinzufügen**
- [ ] Hinzufügen über dasselbe Schnell-Eingabefeld wie bei der Liste, Status startet bei `da`.

### Epic D – Rezepte

**D1 (M) Rezept anlegen und bearbeiten**
*Als Nutzer möchte ich unsere Rezepte in der App speichern.*
- [ ] Felder: Titel (Pflicht), Portionen, Zubereitungszeit (Minuten), Zutaten, Schritte, Notizen, Tags (S), Foto (S).
- [ ] Zutat = Artikel aus dem Katalog (mit Vorschlägen wie bei der Liste) + Mengenangabe als Freitext („200 g“, „1 Prise“) + optional-Markierung.
- [ ] Schritte als nummerierte Liste, umsortierbar.
- [ ] Rezepte sind für beide Nutzer sichtbar und editierbar.

**D2 (M) Rezeptübersicht**
- [ ] Liste aller Rezepte mit Suche nach Titel und Zutat.
- [x] Kategorien (21.12.2026): feste Liste (Frühstück, Hauptgericht, Pasta, Suppe & Eintopf, Salat, Beilage, Snack, Backen, Dessert), mehrere je Rezept, im Formular als Chips. Übersicht mit Filterleiste „Alle · Schnell (≤ 30 min) · Kategorie (Anzahl)“, nur Filter mit Treffern; kombinierbar mit der Suche. Gespeichert in `recipe.tags`.
- [ ] Je Rezept Anzeige „Alles da“ bzw. „3 Zutaten fehlen“ auf Basis des Vorrats.

**D3 (M) Rezept → Einkaufsliste**
*Als Nutzer möchte ich per Knopfdruck fehlende Zutaten auf die Liste setzen.*
- [ ] Button „Zutaten prüfen“ zeigt alle Zutaten mit Vorratsstatus; vorausgewählt sind `leer`, `knapp` und unbekannte (nicht im Vorrat) – optionale Zutaten nicht vorausgewählt.
- [ ] Der Nutzer kann die Auswahl ändern und bestätigt mit „N Artikel auf die Liste“.
- [ ] Einträge bekommen Quelle „Rezept“ und Spezifikation aus Menge + Rezeptname („200 g · Lasagne“).
- [ ] Steht ein Artikel schon offen auf der Liste, wird die Spezifikation ergänzt statt dupliziert.

**D4 (S) Gekocht markieren**
- [ ] „Gekocht“ fragt, welche Zutaten jetzt `knapp`/`leer` sind (Vorauswahl: keine), und setzt den Status entsprechend.

### Epic E – Allgemein

**E1 (M) Artikelkatalog pflegen** – Artikel umbenennen, Kategorie/Lagerort ändern, zusammenführen (Duplikate „Tomate“/„Tomaten“) (S), löschen.
**E2 (entfällt) Bring-Import** – Bewusst kein Import: Wir starten frisch mit den Startdaten (A3).
**E3 (S) Dunkles Design** – folgt der Systemeinstellung.
**E4 (M) Datensicherheit** – Daten sind nur für Mitglieder des Haushalts lesbar (RLS); tägliches Backup durch Supabase bzw. manueller Export als JSON (S).

---

## 3. Spätere Versionen – User Stories

### V2 – Essensplanung

**P1 Wochenplan**
*Als Paar möchten wir für die nächsten Tage planen, was es gibt.*
- [x] Kalenderansicht der nächsten 7 Tage, je Tag Mittag- und Abendessen (bestätigt; Frühstück wird nicht geplant). (Als Liste oder Wochenraster umschaltbar.)
- [x] Rezept oder Freitext („Pizza bestellen“) pro Mahlzeit, Portionen anpassbar. (Portionen je Planeintrag; Mengen werden im Rezept, bei „Fehlende auf die Liste“ und bei „Fehlendes für die Woche“ umgerechnet – nur die Zahl am Anfang, „eine Prise“ bleibt.)
- [x] „Fehlende Zutaten für den Plan auf die Liste“ fasst alle geplanten Rezepte zusammen (ohne Mengenaddition; Spezifikationen werden aneinandergehängt). (Einkaufswagen oben im Plan: geplante Rezepte der angezeigten Woche ab heute, eine Zeile je Artikel.)

**P2 Resteverwertung**
*Als Nutzer möchte ich „einmal kochen, zweimal essen“ planen.*
- [x] Beim Planen eines Rezepts „+ Reste für …“ wählen → zweiter Eintrag am Folgetag (oder gewähltem Tag) als „Reste von …“. (Umgesetzt im Aktionsmenü des Planeintrags: „Reste einplanen“, Vorschlag Folgetag zur selben Mahlzeit, nur nach dem Kochen wählbar.)
- [x] Reste-Einträge erzeugen keine Einkäufe. (Kein „fehlt“-Hinweis an Resten, „Fehlendes für die Woche“ lässt sie weg.)

### V3 – KI-Funktionen

**K1 Haushaltsprofil**
- [x] Felder: Ernährungsweise, Unverträglichkeiten, Abneigungen, Kochzeit werktags/Wochenende, Lieblingsküchen/-gerichte, Reste erwünscht ja/nein. (Einstellungen → Haushaltsprofil; gemeinsam für den Haushalt, alles freiwillig.)
- [x] Wird jeder KI-Anfrage als Kontext mitgegeben, die davon profitiert (Rezeptvorschläge, K2) – der Rezept-Import braucht es nicht. (Die Edge Function `recipe-suggest` lädt es selbst.)

**K2 KI-Rezeptvorschläge**
*Als Nutzer möchte ich Vorschläge, die vorhandene und bald ablaufende Vorräte nutzen.*
- [x] Button „Was koche ich?“ → 3 Vorschläge mit Begründung („nutzt Spinat, MHD morgen“). (Rezepte-Tab; im Vorrat „Ideen per KI“ unter „Zuerst verbrauchen“; optionaler Wunsch, „Andere Vorschläge“.)
- [x] Bald ablaufende Artikel werden bevorzugt; Profil wird beachtet.
- [x] Vorschlag kann als Rezept gespeichert oder direkt eingeplant werden – immer erst nach Bestätigung. („Übernehmen“ öffnet das vorausgefüllte Rezeptformular, „Einplanen“ speichert Rezept und Planeintrag nach Wahl des Tags.)
- [x] Antwortzeit ≤ 15 s mit Ladeanzeige; bei Fehler verständliche Meldung. (Meist 5–15 s; ist Gemini überlastet, länger bzw. Meldung „Gerade zu viele Anfragen“.)

**K3 Rezept-Import aus Link**
- [x] Link teilen (Android-Share-Sheet) oder einfügen → Vorschau des erkannten Rezepts (Titel, Zutaten auf Katalogartikel gemappt, Schritte) → Bearbeiten → Speichern.
- [x] Erst strukturierte Daten (schema.org/Recipe) lesen, KI nur als Fallback. (Fremdsprachige Seiten gehen zum Übersetzen an die KI; Instagram liefert ohne Anmeldung nichts – dort Text kopieren.)

**K4 Rezept-Import aus Foto**
- [ ] Foto einer Kochbuchseite → gleiche Vorschau wie K3.

**K5 Vorrat per Foto**
- [ ] Foto von Kühlschrank/Schrank + Lagerort wählen → Liste erkannter Artikel mit vorgeschlagenem Status.
- [ ] Nutzer bestätigt einzeln oder gesammelt; nichts wird ohne Bestätigung geändert.
- [ ] Hinweis: Artikel, die *nicht* erkannt wurden, werden nicht automatisch auf `leer` gesetzt (nur als Vorschlag mit Häkchen „fehlt evtl.“).

**K6 Rezeptbild**
- [ ] Je Rezept ein Bild, sichtbar in Übersicht und Rezeptansicht; ohne Bild bleibt es beim Symbol wie heute.
- [ ] Ohne KI: eigenes Foto aufnehmen oder aus der Galerie wählen.
- [ ] Mit KI: „Bild erzeugen“ aus Titel und Zutaten → Vorschau, gespeichert erst nach „Übernehmen“; „Neu erzeugen“ möglich.
- [ ] Bilder sind auch offline sichtbar (auf dem Gerät zwischengespeichert).

**K7 Kassenbon abgleichen**
*Als Nutzer möchte ich nach dem Einkauf die tatsächlich gekauften Mengen festhalten, ohne sie abzutippen.*
- [x] Digitalen Kassenbon (PDF, z. B. aus der Kaufland-App) an Küchenzettel teilen → Prüfansicht: abgehakt und auf dem Bon, nur auf dem Bon, abgehakt aber nicht auf dem Bon, unklar.
- [x] Das PDF wird auf dem Handy gelesen; an die KI gehen nur Produktnamen, die die App noch nicht kennt, und Artikelnamen. Preise gehen nicht an die KI; Markt und Zahlungsdaten werden weder verschickt noch gespeichert.
- [x] Die App schlägt je Produkt einen Artikel vor (frühere Bons, gleicher Name, KI; ohne KI Name als Wort enthalten, sonst neuer Artikel); unsichere Vorschläge müssen bestätigt werden. Bestätigtes merkt sie sich für den nächsten Bon.
- [x] Gespeichert wird erst nach Bestätigung; derselbe Bon zweimal geteilt legt nichts doppelt an.
- [x] Der bezahlte Preis je Kauf und die Summe je Bon werden gespeichert (Grundlage für „Ausgaben auswerten“); die Prüfansicht zeigt beides.
- [x] Die Menge steht beim Kauf („Zuletzt gekauft: 2 Stück am …“ in der Vorratsansicht), nicht als Bestand.

### V4 – Komfort

**Z1 Barcode-Scan** – EAN scannen → Artikel über lokale Zuordnung oder Open Food Facts erkennen, Zuordnung merken.
**Z2 Push: MHD** – Tägliche Benachrichtigung (einstellbare Uhrzeit), wenn Artikel in ≤ 2 Tagen ablaufen. *Umgesetzt (21.12.2026) etwas ruhiger:* je Artikel eine Erinnerung am Tag vor dem MHD (sonst am MHD selbst), Artikel desselben Tages gebündelt; Uhrzeit 8/12/18 Uhr, pro Gerät an/aus.
**Z3 Push: Liste geändert** – Benachrichtigung, wenn die andere Person ≥ 1 Artikel hinzugefügt hat (gebündelt, max. 1×/15 min, abschaltbar).
**Z4 Homescreen-Widget** – Zeigt offene Einträge, Abhaken direkt im Widget, Tipp öffnet App.

---

## 4. Nicht-funktionale Anforderungen

| Bereich | Anforderung |
|---|---|
| Performance | App-Kaltstart bis bedienbare Liste ≤ 2 s; alle lokalen Aktionen < 100 ms gefühlt. |
| Offline | Liste, Vorrat und Rezepte vollständig offline lesbar; Liste und Vorrat offline schreibbar (Rezepte im MVP ebenfalls, KI-Funktionen nur online). |
| Datenumfang | Ausgelegt für ~2 000 Artikel, ~500 Rezepte, Jahre an Listenhistorie – passt komplett lokal auf das Gerät. |
| Sicherheit | Keine API-Keys in der App; RLS auf allen Tabellen; KI nur über Supabase Edge Functions mit Auth-Prüfung. |
| Kosten | Supabase Free Tier (inkl. Edge Functions), EAS Free Tier; Claude-Kosten mit Ausgabenlimit (z. B. 5 €/Monat). |
| Wartbarkeit | Ein Datenmodell, wenig Infrastruktur, automatische Tests für Sync-Logik und Geschäftsregeln. |
| Sprache | Nur Deutsch, Texte trotzdem zentral (eine Datei), um Tippfehler leicht zu korrigieren. |
