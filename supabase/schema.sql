-- Агро Смарт Консултинг — Supabase + PostGIS
-- Пусни веднъж в SQL Editor на празен проект.
--
-- Права:
--   admin  — всичко, включително посещенията
--   client — своите стопанства, полета и обработки (чете, добавя, редактира)
--            трие само обработки, които сам е въвел
--            качва снимки към свои полета и обработки
--            НЕ вижда visits
-- Първият админ се вдига ръчно след регистрация (заявката е най-отдолу).

create extension if not exists postgis with schema extensions;

create type public.user_role as enum ('admin', 'client');

-- ---------------------------------------------------------------------------
-- Таблици
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role public.user_role not null default 'client',
  email text,
  created_at timestamptz not null default now(),
  constraint profiles_email_unique unique (email)
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  village text,
  user_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.fields (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null,
  block_code text,
  area_dka numeric(12, 2),
  geom extensions.geometry(Polygon, 4326),
  photos text[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint fields_area_nonnegative check (area_dka is null or area_dka >= 0),
  constraint fields_geom_valid check (geom is null or extensions.st_isvalid(geom))
);

create table public.treatments (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.fields (id) on delete cascade,
  season text not null,
  operation_type text not null,
  product text,
  norm text,
  treatment_date date not null,
  notes text,
  photos text[] not null default '{}',
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.visits (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.fields (id) on delete cascade,
  visit_date date not null,
  observation text,
  recommendation text,
  photos text[] not null default '{}',
  created_at timestamptz not null default now()
);

comment on table public.visits is 'Само за админ. Клиентът няма select/insert/update/delete.';
comment on column public.fields.area_dka is 'Декари, въведени ръчно. Полигонът е отделно — GPS площта често не съвпада с блока.';
comment on column public.fields.photos is 'Пътища в bucket field-photos, не публични URL.';
comment on column public.treatments.photos is 'Пътища в bucket field-photos. Снимките от оглед са в visits и клиентът не ги вижда.';
comment on column public.treatments.norm is 'Свободен текст, напр. 200 мл/дка или 15 кг/дка.';

-- ---------------------------------------------------------------------------
-- Индекси
-- ---------------------------------------------------------------------------

create index fields_client_id_idx on public.fields (client_id);
create index fields_geom_gix on public.fields using gist (geom);
create index clients_user_id_idx on public.clients (user_id);
create index treatments_field_id_idx on public.treatments (field_id);
create index treatments_created_by_idx on public.treatments (created_by);
create index treatments_date_idx on public.treatments (treatment_date);
create index visits_field_id_idx on public.visits (field_id);
create index visits_date_idx on public.visits (visit_date);

-- ---------------------------------------------------------------------------
-- Функции (security definer — RLS не ги зацикля)
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function public.owns_client(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.clients
    where id = p_client_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.owns_field(p_field_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.fields f
    join public.clients c on c.id = f.client_id
    where f.id = p_field_id
      and c.user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.owns_client(uuid) from public;
revoke all on function public.owns_field(uuid) from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.owns_client(uuid) to authenticated;
grant execute on function public.owns_field(uuid) to authenticated;

-- Нов потребител винаги става client. Админ се слага после с SQL отдолу.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    'client'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Клиент не си сменя ролята и id-то. service role (auth.uid() is null) минава.
create or replace function public.protect_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.id is distinct from old.id then
    raise exception 'profiles.id не се сменя';
  end if;
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'ролята се сменя само от админ';
  end if;
  return new;
end;
$$;

create trigger profiles_protect
  before update on public.profiles
  for each row
  execute function public.protect_profile();

-- Клиент не може да си прехвърли стопанството на друг акаунт.
create or replace function public.protect_client_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id се сменя само от админ';
  end if;
  return new;
end;
$$;

create trigger clients_protect_owner
  before update on public.clients
  for each row
  execute function public.protect_client_owner();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.fields enable row level security;
alter table public.treatments enable row level security;
alter table public.visits enable row level security;

-- profiles
create policy profiles_select
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

create policy profiles_update
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- clients: админът създава стопанството и връзва user_id
create policy clients_select
  on public.clients
  for select
  to authenticated
  using (public.is_admin() or user_id = auth.uid());

create policy clients_insert
  on public.clients
  for insert
  to authenticated
  with check (public.is_admin());

create policy clients_update
  on public.clients
  for update
  to authenticated
  using (public.is_admin() or user_id = auth.uid())
  with check (public.is_admin() or user_id = auth.uid());

create policy clients_delete
  on public.clients
  for delete
  to authenticated
  using (public.is_admin());

-- fields
create policy fields_select
  on public.fields
  for select
  to authenticated
  using (public.is_admin() or public.owns_client(client_id));

create policy fields_insert
  on public.fields
  for insert
  to authenticated
  with check (public.is_admin() or public.owns_client(client_id));

create policy fields_update
  on public.fields
  for update
  to authenticated
  using (public.is_admin() or public.owns_client(client_id))
  with check (public.is_admin() or public.owns_client(client_id));

create policy fields_delete
  on public.fields
  for delete
  to authenticated
  using (public.is_admin());

-- treatments: клиентът вижда всички върху своите полета,
-- но трие и преписва само своите редове
create policy treatments_select
  on public.treatments
  for select
  to authenticated
  using (public.is_admin() or public.owns_field(field_id));

create policy treatments_insert
  on public.treatments
  for insert
  to authenticated
  with check (
    public.is_admin()
    or (public.owns_field(field_id) and created_by = auth.uid())
  );

create policy treatments_update
  on public.treatments
  for update
  to authenticated
  using (
    public.is_admin()
    or (public.owns_field(field_id) and created_by = auth.uid())
  )
  with check (
    public.is_admin()
    or (public.owns_field(field_id) and created_by = auth.uid())
  );

create policy treatments_delete
  on public.treatments
  for delete
  to authenticated
  using (
    public.is_admin()
    or (public.owns_field(field_id) and created_by = auth.uid())
  );

-- visits: никаква политика за client → отказ по подразбиране
create policy visits_admin_all
  on public.visits
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Права за API ролята. anon няма достъп.
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.clients, public.fields, public.treatments, public.visits from anon;
revoke all on public.profiles, public.clients, public.fields, public.treatments, public.visits from public;

grant select, update on public.profiles to authenticated;
grant select, update on public.clients to authenticated;
grant select, insert, update on public.fields to authenticated;
grant select, insert, update, delete on public.treatments to authenticated;
grant select, insert, update, delete on public.visits to authenticated;

grant insert, delete on public.clients to authenticated;
grant delete on public.fields to authenticated;

-- ---------------------------------------------------------------------------
-- Storage
-- field-photos: {auth.uid()}/...  — клиентът качва само в своята папка
-- visit-photos: само админ
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values
  ('field-photos', 'field-photos', false),
  ('visit-photos', 'visit-photos', false)
on conflict (id) do nothing;

create policy field_photos_read
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'field-photos'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

create policy field_photos_insert
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'field-photos'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

create policy field_photos_update
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'field-photos'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  )
  with check (
    bucket_id = 'field-photos'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

create policy field_photos_delete
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'field-photos'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

create policy visit_photos_admin
  on storage.objects
  for all
  to authenticated
  using (bucket_id = 'visit-photos' and public.is_admin())
  with check (bucket_id = 'visit-photos' and public.is_admin());

-- След като се регистрираш, пусни това веднъж (замени имейла ако трябва):
-- update public.profiles
-- set role = 'admin'
-- where email = 'agrosmartconsultingbg@gmail.com';
