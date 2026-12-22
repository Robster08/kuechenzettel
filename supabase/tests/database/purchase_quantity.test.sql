-- Menge und Bon-Namen am Kauf (Kassenbon-Import): Abgleich über sync_push, Grenzen, Zugriff.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@test.local'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@test.local');
create temp table ids (name text primary key, value text);
create temp table result (value jsonb);
grant all on ids, result to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
insert into ids values ('household_a', public.create_household('Haushalt A')::text);

insert into result select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'item', 'fields', jsonb_build_object(
    'id', '11111111-1111-4111-8111-111111111111',
    'household_id', (select value from ids where name = 'household_a'),
    'name', 'Milch', 'name_normalized', 'milch', 'created_at', '2026-01-01T10:00:00Z')),
  jsonb_build_object('table', 'purchase', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222',
    'household_id', (select value from ids where name = 'household_a'),
    'item_id', '11111111-1111-4111-8111-111111111111',
    'purchased_at', '2026-01-01T10:00:00Z', 'created_at', '2026-01-01T10:00:00Z')),
  jsonb_build_object('table', 'purchase', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222',
    'quantity', '2 × 1 l', 'receipt_names', E'KLC H-Milch\nBio Milch'))
));
select is((select value -> 'rejected' from result), '[]'::jsonb, 'Kauf anlegen und Menge nachtragen');
select results_eq(
  'select quantity, receipt_names from public.purchase',
  $$ values ('2 × 1 l'::text, E'KLC H-Milch\nBio Milch'::text) $$,
  'Menge und Bon-Namen sind gespeichert'
);

delete from result;
insert into result select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'purchase', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222', 'quantity', repeat('x', 121))),
  jsonb_build_object('table', 'purchase', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222', 'receipt_names', repeat('x', 2001)))
));
select is(
  (select jsonb_agg(r -> 'code') from result, jsonb_array_elements(value -> 'rejected') as r),
  '["23514", "23514"]'::jsonb,
  'Zu lange Menge und zu lange Bon-Namen werden abgelehnt'
);

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select is((select count(*)::int from public.purchase), 0, 'B sieht die Käufe von A nicht');

select * from finish();
rollback;
