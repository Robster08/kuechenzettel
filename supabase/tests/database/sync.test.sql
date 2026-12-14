-- Prüft sync_push: Anlegen, feldweises Ändern, Ablehnungen einzeln, ID-Umleitung, RLS.
-- Ausführen: npx supabase test db   (lokale Supabase muss laufen, siehe README)
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@test.local'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@test.local');

create temporary table ids (name text primary key, value text) on commit drop;
grant all on ids to authenticated;

-- ---- Nutzer A: Haushalt, dann Artikel + Listeneintrag per Patch
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
insert into ids values ('household_a', public.create_household('Haushalt A')::text);

select is(
  public.sync_push(jsonb_build_array(
    jsonb_build_object('table', 'item', 'fields', jsonb_build_object(
      'id', '11111111-1111-4111-8111-111111111111',
      'household_id', (select value from ids where name = 'household_a'),
      'name', 'Milch', 'name_normalized', 'milch', 'track_in_pantry', true,
      'created_at', '2026-01-01T10:00:00.000Z')),
    jsonb_build_object('table', 'shopping_item', 'fields', jsonb_build_object(
      'id', '22222222-2222-4222-8222-222222222222',
      'household_id', (select value from ids where name = 'household_a'),
      'item_id', '11111111-1111-4111-8111-111111111111',
      'state', 'open', 'note', '2 l', 'updated_at', '1999-01-01T00:00:00Z'))
  )),
  '{"rejected": [], "redirects": []}'::jsonb,
  'Neue Zeilen werden ohne Ablehnung angelegt'
);
select is((select count(*)::int from public.shopping_item), 1, 'Listeneintrag ist angelegt');
select ok(
  (select updated_at > now() - interval '1 minute' from public.shopping_item),
  'updated_at setzt der Server, nicht das Gerät'
);
select is(
  (select created_at from public.item),
  '2026-01-01T10:00:00Z'::timestamptz,
  'created_at vom Gerät bleibt beim Anlegen erhalten'
);

-- Feldweise ändern: nur state, note bleibt
select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'shopping_item', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222', 'state', 'done'))
));
select is(
  (select state || ' / ' || note from public.shopping_item),
  'done / 2 l',
  'Ein Patch ändert nur die übergebenen Felder'
);

-- Ablehnungen einzeln: unbekannte Tabelle; doppelter Artikelname wird umgeleitet; der Rest geht durch.
-- Der Listeneintrag zum doppelten Artikel verweist noch auf die alte ID → Fremdschlüssel-Fehler.
create temporary table result (value jsonb) on commit drop;
grant all on result to authenticated;
insert into result select public.sync_push(jsonb_build_array(
  jsonb_build_object('table', 'household_member', 'fields', jsonb_build_object(
    'id', '33333333-3333-4333-8333-333333333333')),
  jsonb_build_object('table', 'item', 'fields', jsonb_build_object(
    'id', '44444444-4444-4444-8444-444444444444',
    'household_id', (select value from ids where name = 'household_a'),
    'name', 'milch', 'name_normalized', 'milch')),
  jsonb_build_object('table', 'shopping_item', 'fields', jsonb_build_object(
    'id', '22222222-2222-4222-8222-222222222222', 'note', '1 l')),
  jsonb_build_object('table', 'purchase', 'fields', jsonb_build_object(
    'id', '66666666-6666-4666-8666-666666666666',
    'household_id', (select value from ids where name = 'household_a'),
    'item_id', '44444444-4444-4444-8444-444444444444',
    'purchased_at', '2026-01-01T10:00:00Z'))
));
select is(
  (select jsonb_agg(jsonb_build_object('index', r -> 'index', 'code', r -> 'code'))
     from result, jsonb_array_elements(value -> 'rejected') as r),
  '[{"code": "22023", "index": 0}, {"code": "23503", "index": 3}]'::jsonb,
  'Abgelehnte Patches kommen einzeln zurück'
);
select is(
  (select value -> 'redirects' from result),
  '[{"index": 1, "from": "44444444-4444-4444-8444-444444444444", "to": "11111111-1111-4111-8111-111111111111"}]'::jsonb,
  'Doppelter Artikelname wird auf den bestehenden Artikel umgeleitet'
);
select is((select note from public.shopping_item), '1 l', 'Patches nach einer Ablehnung werden trotzdem eingespielt');
select is((select count(*)::int from public.item), 1, 'Doppelter Artikelname wird nicht angelegt');
select is(
  (select name from public.item),
  'Milch',
  'Der zuerst angekommene Artikel bleibt unverändert'
);
select is(
  (select r ->> 'code'
     from jsonb_array_elements(public.sync_push(jsonb_build_array(
       jsonb_build_object('table', 'item', 'fields', jsonb_build_object(
         'id', '77777777-7777-4777-8777-777777777777',
         'household_id', (select value from ids where name = 'household_a'),
         'name', 'Butter', 'name_normalized', 'butter')),
       jsonb_build_object('table', 'item', 'fields', jsonb_build_object(
         'id', '77777777-7777-4777-8777-777777777777', 'name_normalized', 'milch'))
     )) -> 'rejected') as r),
  '23505',
  'Umbenennen auf einen vorhandenen Namen wird abgelehnt, nicht umgeleitet'
);

select throws_ok(
  $$ select public.sync_push('{"kein": "array"}'::jsonb) $$,
  '22023', null,
  'Kein Array → Fehler'
);

-- ---- Nutzer B: eigener Haushalt, darf Zeilen von A weder ändern noch übernehmen
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select public.create_household('Haushalt B');

select is(
  (select r ->> 'code'
     from jsonb_array_elements(public.sync_push(jsonb_build_array(
       jsonb_build_object('table', 'shopping_item', 'fields', jsonb_build_object(
         'id', '22222222-2222-4222-8222-222222222222', 'state', 'removed'))
     )) -> 'rejected') as r),
  '42501',
  'B kann den Listeneintrag von A nicht ändern'
);
select is(
  (select r ->> 'code'
     from jsonb_array_elements(public.sync_push(jsonb_build_array(
       jsonb_build_object('table', 'category', 'fields', jsonb_build_object(
         'id', '55555555-5555-4555-8555-555555555555',
         'household_id', (select value from ids where name = 'household_a'),
         'name', 'Fremd'))
     )) -> 'rejected') as r),
  '42501',
  'B kann nicht in den Haushalt von A schreiben'
);

reset role;
select is(
  (select state from public.shopping_item where id = '22222222-2222-4222-8222-222222222222'),
  'done',
  'Listeneintrag von A ist unverändert'
);

-- ---- Anonym: darf sync_push nicht aufrufen
set local role anon;
select throws_ok(
  $$ select public.sync_push('[]'::jsonb) $$,
  '42501', null,
  'Anonyme Aufrufe sind nicht erlaubt'
);

select * from finish();
rollback;
