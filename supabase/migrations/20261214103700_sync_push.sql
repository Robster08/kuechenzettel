-- Sync: Patches aus der Outbox der App einspielen (M1, Schritt 3).
-- Konzept: docs/architektur.md, Abschnitt 3.2.
--
-- Ein Patch ist {"table": "<name>", "fields": {"id": "<uuid>", …nur geänderte Spalten…}}.
-- Je Patch: Zeile mit genau diesen Spalten ändern, falls sie existiert – sonst anlegen.
-- So überschreibt ein Patch nur die Felder, die das Gerät wirklich geändert hat.
--
-- security invoker: RLS gilt wie bei direkten Zugriffen. Jeder Patch läuft in einem eigenen
-- Teilschritt; ein abgelehnter Patch (fremder Haushalt, doppelter Artikelname, …) bricht den
-- Rest nicht ab, sondern kommt mit Index und Fehlercode in `rejected` zurück.

create function public.sync_push(patches jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  synced_tables constant text[] := array[
    'category', 'storage_location', 'item', 'pantry_item', 'shopping_item',
    'purchase', 'recipe', 'recipe_ingredient', 'recipe_step'
  ];
  -- Setzt der Server selbst (Trigger) bzw. ändert sich nach dem Anlegen nie.
  insert_skip constant text[] := array['updated_at', 'updated_by'];
  update_skip constant text[] := array['id', 'created_at', 'updated_at', 'updated_by'];
  patch jsonb;
  patch_index integer := -1;
  tbl text;
  fields jsonb;
  row_id uuid;
  insert_cols text[];
  set_list text;
  affected integer;
  violated text;
  rejected jsonb := '[]'::jsonb;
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
          if violated is distinct from tbl || '_pkey' then
            raise;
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
      rejected := rejected || jsonb_build_object(
        'index', patch_index, 'code', sqlstate, 'message', sqlerrm
      );
    end;
  end loop;

  return jsonb_build_object('rejected', rejected);
end;
$$;

revoke execute on function public.sync_push(jsonb) from public, anon;
grant execute on function public.sync_push(jsonb) to authenticated;
