-- Essensplanung (V2): Planeinträge je Tag und Mahlzeit.
-- Fachliche Beschreibung: docs/datenmodell.md, Abschnitt „Planeintrag“; Anforderungen P1/P2.
--
-- Ein Eintrag ist ein Rezept oder ein Freitext („Pizza bestellen“). Reste-Einträge verweisen über
-- leftovers_of_id auf den Eintrag, an dem gekocht wird, und tragen dasselbe Rezept (zur Anzeige);
-- sie erzeugen keine Einkäufe. Mehrere Einträge je Mahlzeit sind erlaubt, daher zufällige IDs.

create table public.meal_plan_entry (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  date date not null,
  meal text not null check (meal in ('lunch', 'dinner')),
  recipe_id uuid references public.recipe (id) on delete set null,
  free_text text check (free_text is null or length(free_text) <= 200),
  servings integer check (servings > 0),
  leftovers_of_id uuid references public.meal_plan_entry (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz,
  constraint meal_plan_entry_content check (
    recipe_id is not null or length(trim(coalesce(free_text, ''))) > 0
  ),
  constraint meal_plan_entry_not_own_leftovers check (leftovers_of_id is distinct from id)
);

create trigger set_sync_columns before insert or update on public.meal_plan_entry
  for each row execute function public.set_sync_columns();
alter table public.meal_plan_entry enable row level security;
create policy household_members on public.meal_plan_entry for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));
create index meal_plan_entry_sync_idx on public.meal_plan_entry (household_id, updated_at);
create index meal_plan_entry_date_idx on public.meal_plan_entry (household_id, date);
alter publication supabase_realtime add table public.meal_plan_entry;

-- sync_push kennt die neue Tabelle: Funktion unverändert bis auf die Liste synced_tables.
create or replace function public.sync_push(patches jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  synced_tables constant text[] := array[
    'category', 'storage_location', 'item', 'pantry_item', 'shopping_item',
    'purchase', 'recipe', 'recipe_ingredient', 'recipe_step', 'meal_plan_entry'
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

  return jsonb_build_object('rejected', rejected, 'redirects', redirects);
end;
$$;

