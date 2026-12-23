-- Sync ohne Datenverlust und sauberer Schutz der Mitgliedschaft (Review vom 23.12.2026).
-- Konzept: docs/architektur.md, Abschnitte 3.2 und 3.3.
--
-- 1. Mengen ergänzen: Beim Hinzufügen schickt die App `note_append` statt `note`. Steht der Artikel
--    schon offen auf der Liste, wird die Menge angehängt, sonst gesetzt. Ältere Apps schicken
--    weiter `note` – für sie ändert sich nichts.
-- 2. Vorübergehende Fehler brechen den ganzen Aufruf ab, statt einen Patch endgültig abzulehnen.
-- 3. Mitglieder dürfen an ihrem Eintrag nur Anzeigename und Farbe ändern, nicht den Haushalt.

-- ---------------------------------------------------------------------------
-- 1. und 2. sync_push
-- ---------------------------------------------------------------------------

-- Ersetzt `note_append` durch die fertige `note`. Gleiche Regel wie `noteAfterAdd` in
-- app/src/domain/shopping.ts. Teile, die schon dastehen, kommen nicht doppelt dazu – so darf
-- derselbe Patch auch zweimal ankommen.
create function public.resolve_note_append(fields jsonb, row_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_state text;
  merged text;
  addition text := nullif(fields ->> 'note_append', '');
  part text;
begin
  if not fields ? 'note_append' then
    return fields;
  end if;
  -- Sperren: Zwei gleichzeitige Ergänzungen sollen sich nicht überschreiben. RLS gilt.
  select s.state, nullif(s.note, '') into current_state, merged
    from public.shopping_item s where s.id = row_id for update;
  if current_state is distinct from 'open' or merged is null then
    merged := addition;
  elsif addition is not null then
    for part in select trim(p) from regexp_split_to_table(addition, ';') as p loop
      if part <> '' and not exists (
        select 1 from regexp_split_to_table(merged, ';') as e where trim(e) = part
      ) then
        merged := merged || '; ' || part;
      end if;
    end loop;
  end if;
  return (fields - 'note_append') || jsonb_build_object('note', merged);
end;
$$;

revoke execute on function public.resolve_note_append(jsonb, uuid) from public, anon;
grant execute on function public.resolve_note_append(jsonb, uuid) to authenticated;

-- Unverändert bis auf `resolve_note_append` und die vorübergehenden Fehler.
create or replace function public.sync_push(patches jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  synced_tables constant text[] := array[
    'category', 'storage_location', 'item', 'pantry_item', 'shopping_item',
    'purchase', 'recipe', 'recipe_ingredient', 'recipe_step', 'meal_plan_entry',
    'household_profile'
  ];
  -- Setzt der Server selbst (Trigger) bzw. ändert sich nach dem Anlegen nie.
  insert_skip constant text[] := array['updated_at', 'updated_by'];
  update_skip constant text[] := array['id', 'created_at', 'updated_at', 'updated_by'];
  patch jsonb;
  patch_index integer := -1;
  tbl text;
  fields jsonb;
  patch_fields jsonb;
  row_id uuid;
  insert_cols text[];
  set_list text;
  affected integer;
  violated text;
  rejected jsonb := '[]'::jsonb;
  redirects jsonb := '[]'::jsonb;
  target uuid;
begin
  if jsonb_typeof(patches) is distinct from 'array' then
    raise exception 'patches muss ein JSON-Array sein' using errcode = '22023';
  end if;

  for patch in select value from jsonb_array_elements(patches) loop
    patch_index := patch_index + 1;
    begin
      tbl := patch ->> 'table';
      fields := patch -> 'fields';
      if tbl is null or not (tbl = any (synced_tables)) then
        raise exception 'unbekannte Tabelle: %', tbl using errcode = '22023';
      end if;
      if jsonb_typeof(fields) is distinct from 'object' or fields ->> 'id' is null then
        raise exception 'Patch ohne id' using errcode = '22023';
      end if;
      row_id := (fields ->> 'id')::uuid;
      if tbl = 'shopping_item' then
        patch_fields := fields;
        fields := public.resolve_note_append(patch_fields, row_id);
      end if;

      select string_agg(format('%I = r.%I', key, key), ', ')
        into set_list
        from jsonb_object_keys(fields) as key
        where not (key = any (update_skip));

      -- Erst ändern (nur die übergebenen Spalten). RLS blendet fremde Zeilen aus.
      execute format(
        'update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.id = $2',
        tbl, coalesce(set_list, 'id = t.id'), tbl
      ) using fields, row_id;
      get diagnostics affected = row_count;

      -- Gibt es die Zeile noch nicht: anlegen.
      if affected = 0 then
        select array_agg(key)
          into insert_cols
          from jsonb_object_keys(fields) as key
          where not (key = any (insert_skip));
        begin
          execute format(
            'insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1) r',
            tbl,
            (select string_agg(format('%I', c), ', ') from unnest(insert_cols) as c),
            (select string_agg(format('r.%I', c), ', ') from unnest(insert_cols) as c),
            tbl
          ) using fields;
        exception when unique_violation then
          -- Das andere Gerät hat dieselbe Zeile (deterministische ID) gerade angelegt: dann ändern.
          -- Andere Eindeutigkeitsverletzungen (z. B. doppelter Artikelname) gehen an den Aufrufer.
          get stacked diagnostics violated = constraint_name;
          if violated = 'item_household_name_unique' then
            -- Beide Geräte haben offline denselben neuen Artikel angelegt: Der zuerst angekommene
            -- gilt, dieser Patch wird darauf umgeleitet. Das Gerät schreibt seine Verweise um.
            select i.id into target
              from public.item i
              where i.household_id = (fields ->> 'household_id')::uuid
                and i.name_normalized = fields ->> 'name_normalized'
                and i.deleted_at is null;
            if target is null then
              raise;
            end if;
            redirects := redirects || jsonb_build_object(
              'index', patch_index, 'from', row_id, 'to', target
            );
            continue;
          end if;
          if violated is distinct from tbl || '_pkey' then
            raise;
          end if;
          if tbl = 'shopping_item' then
            -- Jetzt ist die Zeile des anderen Geräts sichtbar: Menge mit ihr zusammenführen.
            fields := public.resolve_note_append(patch_fields, row_id);
          end if;
          execute format(
            'update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.id = $2',
            tbl, coalesce(set_list, 'id = t.id'), tbl
          ) using fields, row_id;
          get diagnostics affected = row_count;
          if affected = 0 then
            -- Zeile existiert, ist aber nicht sichtbar (anderer Haushalt).
            raise exception 'kein Zugriff auf Zeile %', row_id using errcode = '42501';
          end if;
        end;
      end if;
    exception when others then
      -- Vorübergehend (Deadlock, Sperre, Überlast, Verbindung, Abbruch): alles zurückrollen. Das
      -- Gerät behält seine Outbox und sendet dieselben Patches in derselben Reihenfolge noch einmal.
      if left(sqlstate, 2) in ('08', '40', '53', '57', '58') or sqlstate = '55P03' then
        raise;
      end if;
      rejected := rejected || jsonb_build_object(
        'index', patch_index, 'code', sqlstate, 'message', sqlerrm
      );
    end;
  end loop;

  return jsonb_build_object('rejected', rejected, 'redirects', redirects);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Mitgliedschaft
-- ---------------------------------------------------------------------------

-- Bisher prüfte die Regel nur den Nutzer, nicht den Haushalt: Wer die ID eines fremden Haushalts
-- kannte, hätte sich dorthin umtragen können. Beitreten geht nur über redeem_invitation().
drop policy member_update_self on public.household_member;
create policy member_update_self on public.household_member for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and household_id in (select public.my_household_ids())
  );

revoke update on public.household_member from anon, authenticated;
grant update (display_name, color) on public.household_member to authenticated;
