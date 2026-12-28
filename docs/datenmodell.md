# Datenmodell – Küchenzettel

> Stand: 27.12.2026, entspricht den Migrationen in `supabase/migrations/`. **Tabellen-, Spalten- und Code-Bezeichner sind englisch**, die Oberfläche bleibt deutsch. Die Zuordnung der Fachbegriffe steht in Abschnitt 6.

## 1. Grundsätze

1. **Alles hängt am Haushalt.** Jede fachliche Tabelle hat `household_id`; darüber laufen RLS und Sync. Ein zweiter Haushalt ist damit ohne Umbau möglich.
2. **IDs werden auf dem Gerät erzeugt** (UUID), damit offline angelegte Datensätze sofort referenzierbar sind.
3. **Deterministische IDs, wo es fachlich nur einen Datensatz geben darf.** Einkaufslisteneintrag und Vorratseintrag existieren je Artikel genau einmal. Ihre ID ist `uuidv5(household_id + item_id)`. Legen beide Geräte offline denselben Artikel auf die Liste, entsteht dieselbe ID – kein Duplikat, kein Sonderfall im Sync.
4. **Nichts wird hart gelöscht** (für den Sync): `deleted_at` als Grabstein. Grabsteine bleiben liegen; bei der Datenmenge eines Haushalts stört das nicht.
5. **Sync-Spalten in jeder Tabelle:** `created_at`, `updated_at` (vom Server per Trigger gesetzt, Grundlage für inkrementellen Abgleich), `updated_by`, `deleted_at`.
6. **Keine Zähler, die parallel hochgezählt werden.** Kaufhäufigkeit wird aus einem Ereignis-Log (`purchase`, eine Zeile je Kauf) berechnet – das ist konfliktfrei.

## 2. ER-Diagramm

```mermaid
erDiagram
    HOUSEHOLD ||--o{ HOUSEHOLD_MEMBER : has
    USER ||--o| HOUSEHOLD_MEMBER : is
    HOUSEHOLD ||--o{ INVITATION : creates
    HOUSEHOLD ||--o{ CATEGORY : has
    HOUSEHOLD ||--o{ STORAGE_LOCATION : has
    HOUSEHOLD ||--o{ ITEM : has
    CATEGORY ||--o{ ITEM : groups
    STORAGE_LOCATION ||--o{ ITEM : "default location"
    ITEM ||--o| PANTRY_ITEM : "has (max. 1)"
    STORAGE_LOCATION ||--o{ PANTRY_ITEM : stores
    ITEM ||--o| SHOPPING_ITEM : "has (max. 1)"
    ITEM ||--o{ PURCHASE : "was bought"
    HOUSEHOLD ||--o{ RECEIPT : has
    RECEIPT ||--o{ PURCHASE : "priced by"
    HOUSEHOLD ||--o{ RECIPE : has
    RECIPE ||--o{ RECIPE_INGREDIENT : contains
    ITEM ||--o{ RECIPE_INGREDIENT : "used in"
    RECIPE ||--o{ RECIPE_STEP : has
    HOUSEHOLD ||--o{ MEAL_PLAN_ENTRY : plans
    RECIPE ||--o{ MEAL_PLAN_ENTRY : "cooked in"
    MEAL_PLAN_ENTRY ||--o{ MEAL_PLAN_ENTRY : "leftovers of"
    HOUSEHOLD ||--o| HOUSEHOLD_PROFILE : has
    ITEM ||--o{ BARCODE : "recognized by"

    HOUSEHOLD {
        uuid id PK
        text name
    }
    USER {
        uuid id PK "auth.users"
        text email
    }
    HOUSEHOLD_MEMBER {
        uuid household_id FK
        uuid user_id FK "unique"
        text display_name
        text color
    }
    INVITATION {
        text code PK
        uuid household_id FK
        timestamptz expires_at
        uuid redeemed_by
    }
    CATEGORY {
        uuid id PK
        uuid household_id FK
        text name
        int sort_order
    }
    STORAGE_LOCATION {
        uuid id PK
        uuid household_id FK
        text name
        int sort_order
    }
    ITEM {
        uuid id PK
        uuid household_id FK
        text name
        text name_normalized "unique per household"
        uuid category_id FK
        uuid default_location_id FK
        bool track_in_pantry
        bool auto_add_to_list
    }
    PANTRY_ITEM {
        uuid id PK "uuidv5(household, item)"
        uuid item_id FK "unique"
        uuid location_id FK
        text status "available | low | empty"
        date best_before
    }
    SHOPPING_ITEM {
        uuid id PK "uuidv5(household, item)"
        uuid item_id FK "unique"
        text state "open | done | removed"
        text note
        text source "manual | pantry | recipe | plan"
        uuid recipe_id FK
        timestamptz done_at
        uuid done_by
        uuid added_by
    }
    PURCHASE {
        uuid id PK
        uuid item_id FK
        timestamptz purchased_at
        uuid purchased_by
        text quantity
        text receipt_names
        int price_cents
        uuid receipt_id FK
    }
    RECEIPT {
        uuid id PK
        uuid household_id FK
        timestamptz purchased_at
        int total_cents
    }
    RECIPE {
        uuid id PK
        uuid household_id FK
        text title
        int servings
        int duration_minutes
        text notes
        text[] tags
        text photo_path
        text source_url
    }
    RECIPE_INGREDIENT {
        uuid id PK
        uuid recipe_id FK
        uuid item_id FK
        text quantity
        bool optional
        int sort_order
    }
    RECIPE_STEP {
        uuid id PK
        uuid recipe_id FK
        int sort_order
        text text
    }
    MEAL_PLAN_ENTRY {
        uuid id PK
        uuid household_id FK
        date date
        text meal "lunch | dinner"
        uuid recipe_id FK
        text free_text
        int servings
        uuid leftovers_of_id FK
    }
    HOUSEHOLD_PROFILE {
        uuid id PK
        uuid household_id
        text diet
        text intolerances
        text dislikes
        text favorites
        int cooking_time_weekday_min
        int cooking_time_weekend_min
        bool leftovers_wanted
    }
    BARCODE {
        text ean PK
        uuid household_id
        uuid item_id FK
    }
```

*(Die Sync-Spalten `created_at`, `updated_at`, `updated_by` und `deleted_at` sind der Übersicht halber weggelassen. `MEAL_PLAN_ENTRY` kam mit V2, `HOUSEHOLD_PROFILE` mit V3; `BARCODE` ist für V4 eingeplant und existiert noch nicht.)*

## 3. Entitäten im Detail

### Haushalt, Nutzer, Mitglied, Einladung (`household`, `household_member`, `invitation`)
- Nutzer sind Supabases `auth.users` – keine eigene Tabelle.
- `household_member.user_id` ist eindeutig → ein Nutzer, ein Haushalt (MVP). Für mehrere Haushalte pro Nutzer würde man die Eindeutigkeit aufheben und einen „aktiven Haushalt“ wählen lassen.
- Eine Hilfsfunktion `my_household_ids()` (SQL, `security definer`) liefert die Haushalte des angemeldeten Nutzers; alle RLS-Regeln nutzen sie.
- Eine `invitation` wird über die Postgres-Funktion `redeem_invitation(code)` eingelöst (prüft Gültigkeit, legt `household_member` an) – Nutzer haben keinen direkten Schreibzugriff.

### Artikel (`item`, der Katalog)
- Zentrale Entität: Liste, Vorrat, Rezepte und Käufe verweisen darauf.
- `name_normalized` = klein geschrieben, Umlaute vereinheitlicht, getrimmt; eindeutig je Haushalt (Teilindex auf nicht gelöschte). Verhindert „Milch“ und „milch“ als zwei Artikel. Legen zwei Geräte offline gleichzeitig denselben *neuen* Artikel an, löst der Server das beim Hochladen auf: Der zweite Insert wird auf den bestehenden Artikel umgeleitet (Details in `architektur.md`).
- Singular/Plural („Tomate“/„Tomaten“) wird *nicht* automatisch zusammengeführt; ein „Artikel zusammenführen“ gibt es bisher nicht.
- `track_in_pantry = false` für Dinge wie Geschenkpapier; `auto_add_to_list = false` („Nicht nachkaufen“) für Dinge, die man nicht automatisch nachkaufen will; sind sie leer, blendet der Vorrat sie aus.

### Vorratseintrag (`pantry_item`)
- Höchstens einer je Artikel, mit einem Lagerort und einem MHD (`best_before`). Bei mehreren Packungen pflegt man das früheste Datum von Hand; ein Nachkauf ersetzt es (siehe Abschnitt 4).
- `status`: `available` (da), `low` (knapp), `empty` (leer). Ein Artikel ohne Vorratseintrag gilt als „unbekannt“. Leere Einträge behalten ihr MHD, lösen aber keinen Ablauf-Hinweis aus.

### Listeneintrag (`shopping_item`)
- Es gibt genau eine Einkaufsliste je Haushalt (bestätigt) und höchstens einen Eintrag je Artikel. „Hinzufügen“ heißt: Eintrag anlegen oder von `done`/`removed` auf `open` setzen; „Löschen“ heißt `removed`. „Zuletzt gekauft“ ist die Menge der Einträge mit `state = done` und `done_at` in den letzten 30 Tagen.
- `source` steuert die Regel „Vorrat wieder da → automatisch angelegten Eintrag entfernen“: nur bei `source = pantry`.
- `note` (in der Oberfläche „Spezifikation“) ist Freitext; beim Hinzufügen aus Rezepten wird angehängt („200 g · Lasagne; 1 Bund · Salat“).

### Kauf (`purchase`)
- Log: Jedes Abhaken erzeugt eine Zeile, Rückgängig setzt `deleted_at`. Nachträglich geändert wird sie nur durch den Kassenbon (`quantity`, `receipt_names`, `price_cents`, `receipt_id`).
- Speist Vorschläge (Häufigkeit), „zuletzt gekauft“ und spätere Auswertungen.
- `quantity` ist die gekaufte Menge als Freitext („2 × 500 g“, ≤ 120 Zeichen), nur bekannt, wenn ein Bon abgeglichen wurde. Sie gehört zum Kauf und ist **kein** Bestand – der Vorrat bleibt bei da/knapp/leer.
- `receipt_names` sind die Produktnamen vom Bon, einer je Zeile (≤ 2000 Zeichen). Daraus lernt die App: Derselbe Name auf dem nächsten Bon gehört wieder zu diesem Artikel (der jüngste Kauf gewinnt).
- `price_cents` ist der bezahlte Preis in Cent (Rabatt auf das Produkt abgezogen, mehrere Bon-Zeilen zusammengezählt), `receipt_id` der Bon, von dem er stammt. Beides null, wenn kein Bon abgeglichen wurde.

### Kassenbon (`receipt`)
- Je abgeglichenem Bon eine Zeile mit Kaufzeitpunkt und `total_cents`, der bezahlten Summe nach allen Rabatten. Die ID berechnet die App aus Haushalt, Kaufzeitpunkt und Summe (`receiptId()`), ebenso die der Käufe, die erst der Bon anlegt (`receiptPurchaseId()`): Derselbe Bon noch einmal geteilt, auch vom anderen Handy, bleibt eine Zeile.
- Summe minus Preise der zugehörigen Käufe = „Sonstiges“: Pfand, Rabatt auf den ganzen Einkauf, nicht übernommene Zeilen. Es wird berechnet, nicht gespeichert.
- Markt und Zahlungsdaten werden nicht gespeichert.

### Rezept (`recipe`, `recipe_ingredient`, `recipe_step`)
- Zutaten verweisen immer auf einen Artikel – nur so funktioniert der Abgleich mit dem Vorrat. Die Menge (`quantity`) bleibt Freitext (kein Mengen-Tracking, Nicht-Ziel).
- Schritte als eigene Tabelle statt Textfeld, damit Umsortieren und gleichzeitiges Bearbeiten verschiedener Schritte nicht kollidieren.
- `photo_path` ist noch unbenutzt (Rezeptbilder: Roadmap V3).
- `tags` enthält die Kategorien als englische Schlüssel aus einer festen Liste (`breakfast`, `main`, `pasta`, `soup`, `salad`, `side`, `snack`, `baking`, `dessert`; `app/src/domain/recipeCategories.ts`), mehrere je Rezept. Unbekannte Schlüssel ignoriert die App. „Schnell“ ist keine Kategorie, sondern ein Filter (Kochzeit ≤ 30 min).

### Planeintrag (`meal_plan_entry`, V2)
- `recipe_id` oder `free_text` (mindestens eins, Freitext ≤ 200 Zeichen). `leftovers_of_id` verweist auf den Planeintrag, an dem gekocht wird; Reste-Einträge tragen dasselbe `recipe_id` (zur Anzeige) und erzeugen keine Einkäufe.
- `meal` ist `lunch` oder `dinner` (kein Frühstück, siehe P1). `servings` = geplante Portionen (null = wie im Rezept); danach rechnet „Fehlendes für die Woche“ die Mengen um (Regel: `domain/servings.ts` – nur die Zahl am Anfang der Menge, Rest bleibt; ohne Zahl oder ohne Portionen im Rezept unverändert).
- Mehrere Einträge je Tag und Mahlzeit sind erlaubt (Hauptgericht + Salat; zwei Geräte planen gleichzeitig), daher zufällige IDs statt deterministischer.

### Haushaltsprofil (`household_profile`, V3)
- Eine Zeile je Haushalt mit `id = household_id` (Prüfregel): Legen beide Geräte gleichzeitig ein Profil an, wird daraus dieselbe Zeile – `sync_push` macht aus dem zweiten Anlegen ein Ändern.
- Alle Angaben optional (null = keine Angabe), damit ein Patch nur die geänderten Felder trägt. `diet`: `omnivore`, `vegetarian`, `pescetarian`, `vegan`; Kochzeiten in Minuten (Auswahl 20/30/45/60, 60 = „eine Stunde oder länger“).
- Unverträglichkeiten, Abneigungen und Vorlieben (`favorites`, Küchen wie Gerichte) sind Freitext statt `text[]` (je höchstens 300 Zeichen): SQLite kennt keine Listen, und die KI liest Text ohnehin am besten.
- Für Rezeptvorschläge liest die Edge Function `recipe-suggest` das Profil selbst, mit dem Zugang des Nutzers (RLS).

### Barcode (`barcode`, V4)
- Lernende Zuordnung EAN → Artikel je Haushalt.

## 4. Zentrale Geschäftsregeln (werden im Client *und* durch Tests abgesichert)

| Auslöser | Wirkung (in derselben lokalen Transaktion) |
|---|---|
| Listeneintrag → `done` | `purchase` anlegen; wenn `item.track_in_pantry`: Vorratseintrag → `available` (anlegen falls fehlend, am Standard-Lagerort) und MHD neu: bei frischer Ware geschätzt, sonst leer; vorherigen Status und MHD für Rückgängig merken. |
| Rückgängig Abhaken | Listeneintrag → `open`; `purchase` als gelöscht markieren; Vorratsstatus und MHD zurücksetzen. |
| Kassenbon übernehmen, Artikel schon abgehakt | `receipt` anlegen, falls neu; `quantity`, `receipt_names`, `price_cents` und `receipt_id` an den vorhandenen `purchase` (vom Einkaufstag bis 24 Stunden nach dem Bezahlen); derselbe Bon noch einmal ändert nur diese Zeile. Käufe, die er dabei nicht mehr enthält, verlieren `price_cents` und `receipt_id`; Käufe eines anderen Bons bleiben unberührt. |
| Kassenbon übernehmen, nur auf dem Bon | `purchase` anlegen; offenen Listeneintrag → `done`; Vorratseintrag → `available`, MHD wie beim Abhaken – beides nur, wenn es seit dem Kauf nicht geändert wurde. |
| Kassenbon: abgehakt, aber nicht gekauft (nur mit Haken) | `purchase` als gelöscht markieren; erledigten Listeneintrag → `open`; Vorratseintrag `available` → `empty` ohne MHD. |
| Vorrat → `low`/`empty` | wenn `item.auto_add_to_list` und kein offener Listeneintrag: Listeneintrag → `open`, `source = pantry`. |
| „Nicht nachkaufen“ | `item.auto_add_to_list = false`; offenen Listeneintrag mit `source = pantry` → `removed`. Wieder an: wie Vorrat → `low`/`empty`, falls knapp oder leer. |
| Vorrat → `available` | offenen Listeneintrag mit `source = pantry` → `removed`. |
| Eintrag löschen (Wischen) | Listeneintrag → `removed` (kein Grabstein, da die ID je Artikel wiederverwendet wird). |
| Rezept → Liste | je ausgewählter Zutat: Listeneintrag → `open`, `source = recipe`, Spezifikation anhängen. |
| Planeintrag entfernen | auch seine Reste-Einträge (`leftovers_of_id`) → `deleted_at`; Rückgängig stellt alle wieder her. |

Die Regeln laufen **im Client**, nicht als Datenbank-Trigger: So greifen sie auch offline sofort, und der Server bleibt ein dummer, sicherer Datenspeicher. Weil die betroffenen Datensätze deterministische IDs haben, ist es egal, wenn beide Geräte dieselbe Regel auslösen – das Ergebnis ist identisch.

## 5. Indizes (Auswahl)

- `item (household_id, name_normalized) unique where deleted_at is null`
- `pantry_item (household_id, item_id) unique`, `shopping_item (household_id, item_id) unique`
- Je Tabelle `(household_id, updated_at)` für den inkrementellen Abgleich
- `pantry_item (household_id, best_before) where best_before is not null`

## 6. Begriffe: Oberfläche ↔ Code

| Oberfläche (deutsch) | Code / Datenbank |
|---|---|
| Haushalt, Mitglied, Einladung | `household`, `household_member`, `invitation` |
| Artikel | `item` |
| Kategorie (Ladenbereich) | `category` |
| Lagerort | `storage_location` |
| Vorratseintrag | `pantry_item` |
| da / knapp / leer | `available` / `low` / `empty` |
| MHD | `best_before` |
| Einkaufslisteneintrag | `shopping_item` |
| offen / erledigt / entfernt | `open` / `done` / `removed` |
| Spezifikation | `note` |
| Kauf, gekaufte Menge, Namen auf dem Kassenbon, Preis | `purchase`, `quantity`, `receipt_names`, `price_cents` |
| Kassenbon, bezahlte Summe | `receipt`, `total_cents` |
| Rezept, Zutat, Schritt | `recipe`, `recipe_ingredient`, `recipe_step` |
| Planeintrag, Reste | `meal_plan_entry`, `leftovers_of_id` |
| Haushaltsprofil | `household_profile` |
