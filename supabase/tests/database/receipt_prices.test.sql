-- Preise aus dem Kassenbon: Bon und Käufe über sync_push, Prüfregeln, RLS, Realtime.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

select ok(
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'receipt'),
  'receipt hat eine RLS-Richtlinie'
);
select ok(
  exists (select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'receipt'),
  'receipt ist in Realtime'
);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@test.local'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@test.local');
create temp table ids (name text primary key, value text);
create temp table result (value jsonb);
grant all on ids, result to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
insert into ids values ('household_a', public.create_household('Haushalt A')::text);

select is(
  public.sync_push(jsonb_build_array(
    jsonb_build_object('table', 'item', 'fields', jsonb_build_object(
      'id', '11111111-1111-4111-8111-111111111111',
      'household_id', (select value from ids where name = 'household_a'),
      'name', 'Milch', 'name_normalized', 'milch', 'created_at', '2026-01-01T10:00:00Z')),
    jsonb_build_object('table', 'receipt', 'fields', jsonb_build_object(
      'id', '33333333-3333-4333-8333-333333333333',
      'household_id', (select value from ids where name = 'household_a'),
      'purchased_at', '2026-01-01T10:00:00Z', 'total_cents', 1600,
      'created_at', '2026-01-01T10:00:00Z')),
    jsonb_build_object('table', 'purchase', 'fields', jsonb_build_object(
      'id', '22222222-2222-4222-8222-222222222222',
      'household_id', (select value from ids where name = 'household_a'),
      'item_id', '11111111-1111-4111-8111-111111111111',
      'purchased_at', '2026-01-01T10:00:00Z', 'created_at', '2026-01-01T10:00:00Z',
      'price_cents', 119, 'receipt_id', '33333333-3333-4333-8333-333333333333'))
  )),
  '{"rejected": [], "redirects": []}'::jsonb,
  'Bon und Kauf mit Preis anlegen'
);
-- Das andere Gerät teilt denselben Bon: gleiche ID, also ändern statt verdoppeln.
select is(
  public.sync_push(jsonb_build_array(
    jsonb_build_object('table', 'receipt', 'fields', jsonb_build_object(
      'id', '33333333-3333-4333-8333-333333333333',
      'household_id', (select value from ids where name = 'household_a'),
      'purchased_at', '2026-01-01T10:00:00Z', 'total_cents', 1500,
      'created_at', '2026-01-01T11:00:00Z'))
  )),
  '{"rejected": [], "redirects": []}'::jsonb,
  'Derselbe Bon noch einmal'
);
select results_eq(
  'select r.total_cents, p.price_cents from public.receipt r join public.purchase p on p.receipt_id = r.id',
  $$ values (1500, 119) $$,
  'Ein Bon mit neuer Summe und dem Preis des Kaufs'
);

insert into result select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'receipt', 'fields', jsonb_build_object(
    'id', '33333333-3333-4333-8333-333333333333', 'total_cents', -1)),
  jsonb_build_object('table', 'purchase', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222', 'price_cents', -1)),
  jsonb_build_object('table', 'purchase', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222',
    'receipt_id', '99999999-9999-4999-8999-999999999999'))
));
select is(
  (select jsonb_agg(r -> 'code') from result, jsonb_array_elements(value -> 'rejected') as r),
  '["23514", "23514", "23503"]'::jsonb,
  'Negative Beträge und unbekannter Bon werden abgelehnt'
);

-- ---- Nutzer B: sieht und ändert nichts von A
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select is((select count(*)::int from public.receipt), 0, 'B sieht die Bons von A nicht');
delete from result;
insert into result select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'receipt', 'fields', jsonb_build_object(
    'id', '33333333-3333-4333-8333-333333333333',
    'household_id', (select value from ids where name = 'household_a'),
    'purchased_at', '2026-01-01T10:00:00Z', 'total_cents', 1,
    'created_at', '2026-01-01T10:00:00Z'))
));
select is(
  (select jsonb_agg(r -> 'code') from result, jsonb_array_elements(value -> 'rejected') as r),
  '["42501"]'::jsonb,
  'B kann den Bon von A nicht überschreiben'
);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
select is((select total_cents from public.receipt), 1500, 'Der Bon von A ist unverändert');

select * from finish();
rollback;
