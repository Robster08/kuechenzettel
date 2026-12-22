-- Kassenbon-Import: gekaufte Menge und Namen auf dem Bon am Kauf (docs/datenmodell.md, „Kauf“).
--
-- Beide Spalten sind optional: Beim Abhaken ist die Menge nicht bekannt, sie kommt erst mit dem
-- Bon. receipt_names (eine Zeile je Name) ist zugleich das Gedächtnis der Zuordnung: Steht
-- derselbe Name auf dem nächsten Bon, gilt der Artikel des letzten Kaufs.
-- RLS, Trigger und Realtime der Tabelle gelten weiter; sync_push arbeitet mit allen Spalten.

alter table public.purchase
  add column quantity text check (length(quantity) <= 120),
  add column receipt_names text check (length(receipt_names) <= 2000);
