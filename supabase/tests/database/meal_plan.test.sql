-- Prüft die Essensplanung (meal_plan_entry): Sync, Prüfregeln, RLS, Realtime.
-- Ausführen: npx supabase test db   (lokale Supabase muss laufen, siehe README)
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

-- Alle Tabellen mit household_id sind in Realtime und haben eine Richtlinie (gilt auch für künftige).
select is(
  (select count(*)::int from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'household_id'
      and c.table_name not in (
        select tablename from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public')
      and c.table_name <> 'invitation'),
  0,
  'Jede Tabelle mit household_id (außer invitation) ist in Realtime'
);
select ok(
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'meal_plan_entry'),
  'meal_plan_entry hat eine RLS-Richtlinie'
);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@test.local'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@test.local');

create temporary table ids (name text primary key, value text) on commit drop;
grant all on ids to authenticated;

-- ---- Nutzer A: Rezept, Planeintrag und Reste per sync_push
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
insert into ids values ('household_a', public.create_household('Haushalt A')::text);

select is(
  public.sync_push(jsonb_build_array(
    jsonb_build_object('table', 'recipe', 'fields', jsonb_build_object(
      'id', '11111111-1111-4111-8111-111111111111',
      'household_id', (select value from ids where name = 'household_a'),
      'title', 'Nudelauflauf', 'created_at', '2026-01-01T10:00:00Z')),
    jsonb_build_object('table', 'meal_plan_entry', 'fields', jsonb_build_object(
      'id', '22222222-2222-4222-8222-222222222222',
      'household_id', (select value from ids where name = 'household_a'),
      'date', '2026-12-20', 'meal', 'dinner',
      'recipe_id', '11111111-1111-4111-8111-111111111111', 'servings', 4,
      'created_at', '2026-01-01T10:00:00Z')),
    jsonb_build_object('table', 'meal_plan_entry', 'fields', jsonb_build_object(
      'id', '33333333-3333-4333-8333-333333333333',
      'household_id', (select value from ids where name = 'household_a'),
      'date', '2026-12-21', 'meal', 'lunch',
      'recipe_id', '11111111-1111-4111-8111-111111111111',
      'leftovers_of_id', '22222222-2222-4222-8222-222222222222',
      'created_at', '2026-01-01T10:00:00Z')),
    jsonb_build_object('table', 'meal_plan_entry', 'fields', jsonb_build_object(
      'id', '44444444-4444-4444-8444-444444444444',
      'household_id', (select value from ids where name = 'household_a'),
      'date', '2026-12-21', 'meal', 'dinner', 'free_text', 'Pizza bestellen',
      'created_at', '2026-01-01T10:00:00Z'))
  )),
  '{"rejected": [], "redirects": []}'::jsonb,
  'Rezept-, Reste- und Freitext-Einträge kommen per sync_push an'
);
select is((select count(*)::int from public.meal_plan_entry), 3, 'A sieht drei Planeinträge');

-- Prüfregeln: ohne Inhalt, unbekannte Mahlzeit, Reste von sich selbst
create temporary table result (value jsonb) on commit drop;
grant all on result to authenticated;
insert into result select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'meal_plan_entry', 'fields', jsonb_build_object(
    'id', '55555555-5555-4555-8555-555555555555',
    'household_id', (select value from ids where name = 'household_a'),
    'date', '2026-12-22', 'meal', 'dinner', 'free_text', '   ',
    'created_at', '2026-01-01T10:00:00Z')),
  jsonb_build_object('table', 'meal_plan_entry', 'fields', jsonb_build_object(
    'id', '66666666-6666-4666-8666-666666666666',
    'household_id', (select value from ids where name = 'household_a'),
    'date', '2026-12-22', 'meal', 'breakfast', 'free_text', 'Müsli',
    'created_at', '2026-01-01T10:00:00Z')),
  jsonb_build_object('table', 'meal_plan_entry', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222',
    'leftovers_of_id', '22222222-2222-4222-8222-222222222222'))
));
select is(
  (select jsonb_agg(r -> 'code') from result, jsonb_array_elements(value -> 'rejected') as r),
  '["23514", "23514", "23514"]'::jsonb,
  'Leerer Eintrag, Frühstück und Reste von sich selbst werden abgelehnt'
);

-- Weich löschen per Patch
select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'meal_plan_entry', 'fields', jsonb_build_object(
    'id', '44444444-4444-4444-8444-444444444444', 'deleted_at', '2026-12-20T12:00:00Z'))
));
select is(
  (select count(*)::int from public.meal_plan_entry where deleted_at is null),
  2,
  'Entfernen setzt deleted_at, die Zeile bleibt'
);

-- ---- Nutzer B: sieht und ändert nichts von A
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
insert into ids values ('household_b', public.create_household('Haushalt B')::text);

select is((select count(*)::int from public.meal_plan_entry), 0, 'B sieht keine Planeinträge von A');

delete from result;
insert into result select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'meal_plan_entry', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222', 'free_text', 'gekapert',
    'household_id', (select value from ids where name = 'household_b'),
    'date', '2026-12-20', 'meal', 'dinner', 'created_at', '2026-01-01T10:00:00Z'))
));
select is(
  (select jsonb_agg(r -> 'code') from result, jsonb_array_elements(value -> 'rejected') as r),
  '["42501"]'::jsonb,
  'B kann einen Planeintrag von A nicht überschreiben'
);
select throws_ok(
  format(
    $$ insert into public.meal_plan_entry (household_id, date, meal, free_text) values (%L, '2026-12-20', 'lunch', 'x') $$,
    (select value from ids where name = 'household_a')
  ),
  '42501', null,
  'B kann nicht in den Plan von A schreiben'
);

-- ---- A sieht den eigenen Eintrag unverändert
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
select is(
  (select coalesce(free_text, '') || '/' || servings from public.meal_plan_entry
    where id = '22222222-2222-4222-8222-222222222222'),
  '/4',
  'Eintrag von A ist unverändert'
);

select * from finish();
rollback;
