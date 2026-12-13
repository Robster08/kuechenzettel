-- Küchenzettel – erstes Schema (MVP-Tabellen).
-- Fachliche Beschreibung: docs/datenmodell.md. Sync-Konzept: docs/architektur.md.
--
-- Grundsätze:
--  * Jede fachliche Tabelle hat household_id; RLS erlaubt Zugriff nur für Mitglieder.
--  * IDs werden auf dem Gerät erzeugt (kein Default nötig, aber für SQL-Tests vorhanden).
--  * Sync-Spalten: created_at, updated_at (Server setzt per Trigger), updated_by, deleted_at.

-- ---------------------------------------------------------------------------
-- Hilfsfunktionen
-- ---------------------------------------------------------------------------

-- Setzt updated_at/updated_by bei jedem Schreiben; created_at bleibt beim Update erhalten.
create function public.set_sync_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Haushalt, Mitglieder, Einladungen
-- ---------------------------------------------------------------------------

create table public.household (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

create table public.household_member (
  household_id uuid not null references public.household (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade, -- MVP: ein Haushalt je Nutzer
  display_name text,
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz,
  primary key (household_id, user_id)
);

create table public.invitation (
  code text primary key,
  household_id uuid not null references public.household (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '48 hours',
  redeemed_by uuid references auth.users (id) on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- Haushalte des angemeldeten Nutzers. security definer, damit RLS-Regeln sie ohne Rekursion nutzen können.
create function public.my_household_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select household_id from public.household_member where user_id = auth.uid();
$$;

-- Legt für den angemeldeten Nutzer einen Haushalt an und macht ihn zum Mitglied.
-- Startdaten (Kategorien, Lagerorte, Artikel) spielt die App danach über den normalen Sync ein.
create function public.create_household(household_name text default 'Unser Haushalt')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;
  if exists (select 1 from public.household_member where user_id = auth.uid()) then
    raise exception 'Nutzer gehört bereits zu einem Haushalt' using errcode = '23505';
  end if;

  insert into public.household (name) values (household_name) returning id into new_id;
  insert into public.household_member (household_id, user_id) values (new_id, auth.uid());
  return new_id;
end;
$$;

-- Erzeugt einen 6-stelligen Einladungscode für den eigenen Haushalt (48 h gültig).
create function public.create_invitation()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_household uuid;
  new_code text;
begin
  select household_id into my_household
  from public.household_member where user_id = auth.uid();
  if my_household is null then
    raise exception 'Kein Haushalt' using errcode = '28000';
  end if;

  loop
    new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.invitation where code = new_code);
  end loop;

  insert into public.invitation (code, household_id) values (new_code, my_household);
  return new_code;
end;
$$;

-- Löst einen Einladungscode ein: Der angemeldete Nutzer wird Mitglied des Haushalts.
create function public.redeem_invitation(invitation_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invitation;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet' using errcode = '28000';
  end if;
  if exists (select 1 from public.household_member where user_id = auth.uid()) then
    raise exception 'Nutzer gehört bereits zu einem Haushalt' using errcode = '23505';
  end if;

  select * into inv from public.invitation
  where code = upper(trim(invitation_code))
  for update;

  if inv.code is null or inv.redeemed_by is not null or inv.expires_at < now() then
    raise exception 'Einladungscode ungültig oder abgelaufen' using errcode = 'P0002';
  end if;

  insert into public.household_member (household_id, user_id) values (inv.household_id, auth.uid());
  update public.invitation set redeemed_by = auth.uid(), redeemed_at = now() where code = inv.code;
  return inv.household_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Katalog: Kategorien, Lagerorte, Artikel
-- ---------------------------------------------------------------------------

create table public.category (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

create table public.storage_location (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

create table public.item (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  name text not null,
  name_normalized text not null,
  category_id uuid references public.category (id) on delete set null,
  default_location_id uuid references public.storage_location (id) on delete set null,
  track_in_pantry boolean not null default true,
  auto_add_to_list boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

-- Ein Name je Haushalt (nicht gelöschte Artikel). Konflikte beim Offline-Anlegen löst sync_push (M1).
create unique index item_household_name_unique
  on public.item (household_id, name_normalized) where deleted_at is null;

-- ---------------------------------------------------------------------------
-- Vorrat, Einkaufsliste, Käufe
-- ---------------------------------------------------------------------------

create table public.pantry_item (
  id uuid primary key, -- deterministisch: uuidv5(household, item), siehe app/src/domain/ids.ts
  household_id uuid not null references public.household (id) on delete cascade,
  item_id uuid not null references public.item (id) on delete cascade,
  location_id uuid references public.storage_location (id) on delete set null,
  status text not null default 'available' check (status in ('available', 'low', 'empty')),
  best_before date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz,
  unique (household_id, item_id)
);

create table public.shopping_item (
  id uuid primary key, -- deterministisch: uuidv5(household, item)
  household_id uuid not null references public.household (id) on delete cascade,
  item_id uuid not null references public.item (id) on delete cascade,
  state text not null default 'open' check (state in ('open', 'done', 'removed')),
  note text,
  source text not null default 'manual' check (source in ('manual', 'pantry', 'recipe', 'plan')),
  recipe_id uuid, -- FK unten, nach Anlage von recipe
  added_by uuid,
  done_at timestamptz,
  done_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz,
  unique (household_id, item_id)
);

-- Nur-anhängendes Kauf-Log (Rückgängig setzt deleted_at).
create table public.purchase (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  item_id uuid not null references public.item (id) on delete cascade,
  purchased_at timestamptz not null default now(),
  purchased_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Rezepte
-- ---------------------------------------------------------------------------

create table public.recipe (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  title text not null,
  servings integer check (servings > 0),
  duration_minutes integer check (duration_minutes >= 0),
  notes text,
  tags text[] not null default '{}',
  photo_path text,
  source_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

alter table public.shopping_item
  add constraint shopping_item_recipe_fk
  foreign key (recipe_id) references public.recipe (id) on delete set null;

create table public.recipe_ingredient (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  recipe_id uuid not null references public.recipe (id) on delete cascade,
  item_id uuid not null references public.item (id) on delete restrict,
  quantity text,
  optional boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

create table public.recipe_step (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  recipe_id uuid not null references public.recipe (id) on delete cascade,
  sort_order integer not null default 0,
  text text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Trigger, Indizes, RLS und Realtime für alle synchronisierten Tabellen
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'household', 'household_member', 'category', 'storage_location', 'item',
    'pantry_item', 'shopping_item', 'purchase', 'recipe', 'recipe_ingredient', 'recipe_step'
  ] loop
    execute format(
      'create trigger set_sync_columns before insert or update on public.%I
         for each row execute function public.set_sync_columns()', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- Tabellen mit household_id-Spalte: gleiches Muster für Index, RLS und Realtime.
  foreach t in array array[
    'household_member', 'category', 'storage_location', 'item',
    'pantry_item', 'shopping_item', 'purchase', 'recipe', 'recipe_ingredient', 'recipe_step'
  ] loop
    execute format(
      'create index %I on public.%I (household_id, updated_at)', t || '_sync_idx', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;

  -- Fachtabellen: Mitglieder dürfen alles im eigenen Haushalt.
  foreach t in array array[
    'category', 'storage_location', 'item',
    'pantry_item', 'shopping_item', 'purchase', 'recipe', 'recipe_ingredient', 'recipe_step'
  ] loop
    execute format(
      'create policy household_members on public.%I for all to authenticated
         using (household_id in (select public.my_household_ids()))
         with check (household_id in (select public.my_household_ids()))', t);
  end loop;
end;
$$;

create index pantry_item_best_before_idx
  on public.pantry_item (household_id, best_before) where best_before is not null;

alter publication supabase_realtime add table public.household;

-- Haushalt: lesen und umbenennen; anlegen nur über create_household().
create policy household_read on public.household for select to authenticated
  using (id in (select public.my_household_ids()));
create policy household_update on public.household for update to authenticated
  using (id in (select public.my_household_ids()))
  with check (id in (select public.my_household_ids()));

-- Mitglieder: alle im Haushalt sehen; nur den eigenen Eintrag (Anzeigename, Farbe) ändern.
create policy member_read on public.household_member for select to authenticated
  using (household_id in (select public.my_household_ids()));
create policy member_update_self on public.household_member for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Einladungen: Mitglieder sehen die Codes ihres Haushalts; erzeugen/einlösen nur über Funktionen.
alter table public.invitation enable row level security;
create policy invitation_read on public.invitation for select to authenticated
  using (household_id in (select public.my_household_ids()));

-- Funktionen nur für angemeldete Nutzer.
revoke execute on function
  public.my_household_ids(), public.create_household(text),
  public.create_invitation(), public.redeem_invitation(text)
  from public, anon;
grant execute on function
  public.my_household_ids(), public.create_household(text),
  public.create_invitation(), public.redeem_invitation(text)
  to authenticated;
