-- Prüft Zugriffsschutz (RLS) und Haushalt/Einladung.
-- Ausführen: npx supabase test db   (lokale Supabase muss laufen, siehe README)
begin;
create extension if not exists pgtap with schema extensions;

select plan(11);

-- 1. Jede Tabelle im Schema public hat RLS aktiviert.
select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0,
  'RLS ist auf allen Tabellen in public aktiv'
);

-- Testnutzer A, B, C
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@test.local'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@test.local'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'c@test.local');

-- Zwischenablage für IDs über Rollenwechsel hinweg
create temporary table ids (name text primary key, value text) on commit drop;
grant all on ids to authenticated;

-- ---- Nutzer A: Haushalt anlegen, Artikel anlegen, Einladung erzeugen
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);

insert into ids values ('household_a', public.create_household('Haushalt A')::text);
select is((select count(*)::int from public.household), 1, 'A sieht genau den eigenen Haushalt');

insert into public.item (household_id, name, name_normalized)
values ((select value::uuid from ids where name = 'household_a'), 'Milch', 'milch');
select is((select count(*)::int from public.item), 1, 'A sieht den eigenen Artikel');

select throws_ok(
  $$ select public.create_household('Zweiter') $$,
  '23505', null,
  'A kann keinen zweiten Haushalt anlegen'
);

insert into ids values ('code', public.create_invitation());

-- ---- Nutzer B: eigener Haushalt, sieht nichts von A
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select public.create_household('Haushalt B');

select is((select count(*)::int from public.item), 0, 'B sieht keine Artikel von A');
select is((select count(*)::int from public.invitation), 0, 'B sieht keine Einladungen von A');

select throws_ok(
  format(
    $$ insert into public.item (household_id, name, name_normalized) values (%L, 'Fremd', 'fremd') $$,
    (select value from ids where name = 'household_a')
  ),
  '42501', null,
  'B kann nicht in den Haushalt von A schreiben'
);

select throws_ok(
  format($$ select public.redeem_invitation(%L) $$, (select value from ids where name = 'code')),
  '23505', null,
  'B (schon in einem Haushalt) kann keine Einladung einlösen'
);

-- ---- Nutzer C: tritt per Code bei und sieht danach die Daten von A
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);

select is(
  public.redeem_invitation(lower((select value from ids where name = 'code'))),
  (select value::uuid from ids where name = 'household_a'),
  'C löst den Code ein (Groß-/Kleinschreibung egal)'
);
select is((select count(*)::int from public.item), 1, 'C sieht danach den Artikel von A');

-- ---- Anonym: sieht nichts
reset role;
set local role anon;
select is((select count(*)::int from public.item), 0, 'Anonyme Zugriffe sehen keine Daten');

select * from finish();
rollback;
