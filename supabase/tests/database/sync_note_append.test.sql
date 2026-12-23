-- Prüft Mengen ergänzen (note_append), Abbruch bei vorübergehenden Fehlern, Schutz der Mitgliedschaft.
-- Ausführen: npx supabase test db   (lokale Supabase muss laufen, siehe README)
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@test.local'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@test.local');

-- Simuliert einen Deadlock beim Anlegen des Artikels „deadlock“.
create function pg_temp.fail_transient() returns trigger language plpgsql as $$
begin
  raise exception 'simuliert' using errcode = '40P01';
end;
$$;
create trigger fail_transient before insert on public.item
  for each row when (new.name_normalized = 'deadlock') execute function pg_temp.fail_transient();

create temporary table ids (name text primary key, value text) on commit drop;
grant all on ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
insert into ids values ('household_b', public.create_household('Haushalt B')::text);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
insert into ids values ('household_a', public.create_household('Haushalt A')::text);

insert into public.item (id, household_id, name, name_normalized)
values ('11111111-1111-4111-8111-111111111111',
        (select value::uuid from ids where name = 'household_a'), 'Milch', 'milch');

-- So setzt ein Gerät „Milch“ mit einer Menge auf die Liste (Anlegen oder wieder öffnen).
create function pg_temp.add_milk(addition text) returns jsonb language sql as $$
  select public.sync_push(jsonb_build_array(jsonb_build_object(
    'table', 'shopping_item', 'fields', jsonb_build_object(
      'id', '22222222-2222-4222-8222-222222222222',
      'household_id', (select value from ids where name = 'household_a'),
      'item_id', '11111111-1111-4111-8111-111111111111',
      'state', 'open', 'note_append', addition))));
$$;
create function pg_temp.note() returns text language sql as $$
  select note from public.shopping_item where id = '22222222-2222-4222-8222-222222222222';
$$;

-- ---- Mengen ergänzen
select is(pg_temp.add_milk('1 l'), '{"rejected": [], "redirects": []}'::jsonb, 'Anlegen klappt');
select is(pg_temp.note(), '1 l', 'Neuer Eintrag bekommt die Menge');
select pg_temp.add_milk('2 l');
select is(pg_temp.note(), '1 l; 2 l', 'Zweites Gerät ergänzt, statt zu überschreiben');
select pg_temp.add_milk('2 l');
select is(pg_temp.note(), '1 l; 2 l', 'Derselbe Patch noch einmal ändert nichts');
select pg_temp.add_milk('2 l; 3 l');
select is(pg_temp.note(), '1 l; 2 l; 3 l', 'Von mehreren Teilen kommt nur Neues dazu');
select pg_temp.add_milk(null);
select is(pg_temp.note(), '1 l; 2 l; 3 l', 'Hinzufügen ohne Menge löscht nichts');

update public.shopping_item set state = 'done';
select pg_temp.add_milk('5 l');
select is(pg_temp.note(), '5 l', 'Nach dem Abhaken zählt nur die neue Menge');
update public.shopping_item set state = 'done';
select pg_temp.add_milk(null);
select is(pg_temp.note(), null, 'Nach dem Abhaken ohne Menge ist sie leer');

select public.sync_push(jsonb_build_array(jsonb_build_object(
  'table', 'shopping_item', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222', 'note', '7 l'))));
select is(pg_temp.note(), '7 l', 'Von Hand geänderte Menge (und ältere App) überschreibt weiterhin');

-- ---- Vorübergehende Fehler
select throws_ok(
  $$ select public.sync_push(jsonb_build_array(
       jsonb_build_object('table', 'shopping_item', 'fields', jsonb_build_object(
         'id', '22222222-2222-4222-8222-222222222222', 'note', '8 l')),
       jsonb_build_object('table', 'item', 'fields', jsonb_build_object(
         'id', '33333333-3333-4333-8333-333333333333',
         'household_id', (select value from ids where name = 'household_a'),
         'name', 'Deadlock', 'name_normalized', 'deadlock')))) $$,
  '40P01', null,
  'Ein vorübergehender Fehler bricht den ganzen Aufruf ab'
);
select is(pg_temp.note(), '7 l', 'Dabei wird auch der Patch davor zurückgerollt');

-- ---- Mitgliedschaft
select lives_ok(
  $$ update public.household_member set display_name = 'Person 1', color = 'blue'
     where user_id = auth.uid() $$,
  'Anzeigename und Farbe darf man selbst ändern'
);
select throws_ok(
  format($$ update public.household_member set household_id = %L $$,
    (select value from ids where name = 'household_b')),
  '42501', null,
  'Niemand kann sich in einen anderen Haushalt umtragen'
);

-- Die Regel hält auch allein, ohne die Spaltenrechte.
reset role;
grant update on public.household_member to authenticated;
set local role authenticated;
select throws_ok(
  format($$ update public.household_member set household_id = %L $$,
    (select value from ids where name = 'household_b')),
  '42501', 'new row violates row-level security policy for table "household_member"',
  'Auch die Zugriffsregel selbst verhindert den Wechsel'
);

-- ---- Fremde und anonyme Aufrufe
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select is(
  (select r ->> 'code' from jsonb_array_elements(pg_temp.add_milk('9 l') -> 'rejected') as r),
  '42501',
  'B kann die Menge von A nicht ergänzen'
);
reset role;
select is(
  has_function_privilege('anon', 'public.resolve_note_append(jsonb, uuid)', 'execute'),
  false,
  'Anonyme Aufrufe sind nicht erlaubt'
);

select * from finish();
rollback;
