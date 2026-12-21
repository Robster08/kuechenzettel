-- Prüft das Haushaltsprofil (household_profile): Sync, Zusammenführen, Prüfregeln, RLS.
-- Ausführen: npx supabase test db   (lokale Supabase muss laufen, siehe README)
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

select ok(
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'household_profile'),
  'household_profile hat eine RLS-Richtlinie'
);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@test.local'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@test.local');

create temporary table ids (name text primary key, value text) on commit drop;
grant all on ids to authenticated;
create temporary table result (value jsonb) on commit drop;
grant all on result to authenticated;

-- ---- Nutzer A: zwei Geräte legen das Profil an, jedes mit einem anderen Feld
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
insert into ids values ('household_a', public.create_household('Haushalt A')::text);

select is(
  public.sync_push(jsonb_build_array(
    jsonb_build_object('table', 'household_profile', 'fields', jsonb_build_object(
      'id', (select value from ids where name = 'household_a'),
      'household_id', (select value from ids where name = 'household_a'),
      'diet', 'vegetarian', 'created_at', '2026-01-01T10:00:00Z'))
  )),
  '{"rejected": [], "redirects": []}'::jsonb,
  'Gerät 1 legt das Profil per sync_push an'
);
select is(
  public.sync_push(jsonb_build_array(
    jsonb_build_object('table', 'household_profile', 'fields', jsonb_build_object(
      'id', (select value from ids where name = 'household_a'),
      'household_id', (select value from ids where name = 'household_a'),
      'dislikes', 'Rosenkohl', 'created_at', '2026-01-01T10:00:05Z'))
  )),
  '{"rejected": [], "redirects": []}'::jsonb,
  'Gerät 2 legt dasselbe Profil an – wird zum Ändern'
);
select is(
  (select diet || '/' || dislikes || '/' || count(*) over () from public.household_profile),
  'vegetarian/Rosenkohl/1',
  'Eine Zeile mit beiden Angaben'
);

-- Prüfregeln: fremde id, unbekannte Ernährung, unsinnige Kochzeit
insert into result select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'household_profile', 'fields', jsonb_build_object(
    'id', '99999999-9999-4999-8999-999999999999',
    'household_id', (select value from ids where name = 'household_a'),
    'created_at', '2026-01-01T10:00:00Z')),
  jsonb_build_object('table', 'household_profile', 'fields', jsonb_build_object(
    'id', (select value from ids where name = 'household_a'), 'diet', 'carnivore')),
  jsonb_build_object('table', 'household_profile', 'fields', jsonb_build_object(
    'id', (select value from ids where name = 'household_a'), 'cooking_time_weekday_min', 0))
));
select is(
  (select jsonb_agg(r -> 'code') from result, jsonb_array_elements(value -> 'rejected') as r),
  '["23514", "23514", "23514"]'::jsonb,
  'Zweites Profil, unbekannte Ernährung und Kochzeit 0 werden abgelehnt'
);

-- ---- Nutzer B: sieht und ändert nichts von A
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
insert into ids values ('household_b', public.create_household('Haushalt B')::text);

select is((select count(*)::int from public.household_profile), 0, 'B sieht das Profil von A nicht');

delete from result;
insert into result select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'household_profile', 'fields', jsonb_build_object(
    'id', (select value from ids where name = 'household_a'),
    'household_id', (select value from ids where name = 'household_a'),
    'diet', 'vegan', 'created_at', '2026-01-01T10:00:00Z'))
));
select is(
  (select jsonb_agg(r -> 'code') from result, jsonb_array_elements(value -> 'rejected') as r),
  '["42501"]'::jsonb,
  'B kann das Profil von A nicht überschreiben'
);
select throws_ok(
  format(
    $$ insert into public.household_profile (id, household_id, diet) values (%L, %L, 'vegan') $$,
    (select value from ids where name = 'household_a'),
    (select value from ids where name = 'household_a')
  ),
  '42501', null,
  'B kann kein Profil für A anlegen'
);

-- ---- A sieht das eigene Profil unverändert
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
select is(
  (select diet from public.household_profile),
  'vegetarian',
  'Profil von A ist unverändert'
);

select * from finish();
rollback;
