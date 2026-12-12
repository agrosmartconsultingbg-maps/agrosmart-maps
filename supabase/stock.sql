-- Склад на стопанството: заприхождане и изписване към обработки.

create table if not exists public.stock_items (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('Препарат', 'Тор', 'Семе')),
  unit text not null check (unit in ('л', 'кг', 'бр')),
  quantity numeric not null default 0 check (quantity >= 0),
  lot text,
  expires_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_moves (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.stock_items (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  invoice text,
  field_id uuid references public.fields (id) on delete set null,
  treatment_id uuid,
  note text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

alter table public.treatments add column if not exists stock_item_id uuid references public.stock_items (id) on delete set null;
alter table public.treatments add column if not exists used_qty numeric;

create index if not exists stock_items_client_idx on public.stock_items (client_id);
create index if not exists stock_moves_client_idx on public.stock_moves (client_id, created_at desc);

alter table public.stock_items enable row level security;
alter table public.stock_moves enable row level security;

drop policy if exists stock_items_read on public.stock_items;
create policy stock_items_read on public.stock_items for select to authenticated
  using (public.is_admin() or public.owns_client(client_id) or exists (
    select 1 from public.client_members m where m.client_id = stock_items.client_id and m.user_id = auth.uid()
  ));

drop policy if exists stock_moves_read on public.stock_moves;
create policy stock_moves_read on public.stock_moves for select to authenticated
  using (public.is_admin() or public.owns_client(client_id) or exists (
    select 1 from public.client_members m where m.client_id = stock_moves.client_id and m.user_id = auth.uid()
  ));

create or replace function public.can_stock(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or public.owns_client(p_client_id)
    or exists (
      select 1 from public.client_members m
      where m.client_id = p_client_id and m.user_id = auth.uid()
    );
$$;

revoke all on function public.can_stock(uuid) from public;
grant execute on function public.can_stock(uuid) to authenticated;

drop function if exists public.list_stock(uuid);

create function public.list_stock(p_client_id uuid)
returns table (
  id uuid,
  name text,
  kind text,
  unit text,
  quantity numeric,
  lot text,
  expires_on date,
  unit_price numeric,
  invoice text
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.name, s.kind, s.unit, s.quantity, s.lot, s.expires_on,
         last_in.unit_price, last_in.invoice
  from public.stock_items s
  left join lateral (
    select m.unit_price, m.invoice
    from public.stock_moves m
    where m.item_id = s.id and m.direction = 'in'
    order by m.created_at desc
    limit 1
  ) last_in on true
  where s.client_id = p_client_id
    and public.can_stock(p_client_id)
  order by s.kind, s.name;
$$;

create or replace function public.list_stock_moves(p_client_id uuid)
returns table (
  id uuid,
  created_at timestamptz,
  direction text,
  quantity numeric,
  unit text,
  item_name text,
  unit_price numeric,
  invoice text,
  field_name text,
  who text,
  note text
)
language sql
stable
security definer
set search_path = public
as $$
  select m.id, m.created_at, m.direction, m.quantity, s.unit, s.name,
         m.unit_price, m.invoice, f.name, coalesce(p.full_name, p.email), m.note
  from public.stock_moves m
  join public.stock_items s on s.id = m.item_id
  left join public.fields f on f.id = m.field_id
  left join public.profiles p on p.id = m.created_by
  where m.client_id = p_client_id
    and public.can_stock(p_client_id)
  order by m.created_at desc
  limit 200;
$$;

create or replace function public.receive_stock(
  p_client_id uuid,
  p_name text,
  p_kind text,
  p_unit text,
  p_quantity numeric,
  p_lot text default '',
  p_expires date default null,
  p_price numeric default null,
  p_invoice text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_name text := nullif(btrim(p_name), '');
begin
  if auth.uid() is null or not public.can_stock(p_client_id) then
    raise exception 'Нямаш достъп до склада.';
  end if;
  if v_name is null then
    raise exception 'Напиши име.';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Количеството трябва да е над 0.';
  end if;
  if p_kind not in ('Препарат', 'Тор', 'Семе') then
    raise exception 'Видът е препарат, тор или семе.';
  end if;
  if p_unit not in ('л', 'кг', 'бр') then
    raise exception 'Мярката е л, кг или бр.';
  end if;

  select id into v_id
  from public.stock_items
  where client_id = p_client_id
    and lower(name) = lower(v_name)
    and unit = p_unit
    and kind = p_kind
  limit 1;

  if v_id is null then
    insert into public.stock_items (client_id, name, kind, unit, quantity, lot, expires_on)
    values (p_client_id, v_name, p_kind, p_unit, p_quantity, nullif(btrim(p_lot), ''), p_expires)
    returning id into v_id;
  else
    update public.stock_items
    set quantity = quantity + p_quantity,
        lot = coalesce(nullif(btrim(p_lot), ''), lot),
        expires_on = coalesce(p_expires, expires_on)
    where id = v_id;
  end if;

  insert into public.stock_moves (item_id, client_id, direction, quantity, unit_price, invoice, note, created_by)
  values (v_id, p_client_id, 'in', p_quantity, p_price, nullif(btrim(p_invoice), ''), 'Заприхождане', auth.uid());

  return v_id;
end;
$$;

create or replace function public.add_treatment_from_stock(
  p_field_id uuid,
  p_stock_item_id uuid,
  p_dose numeric,
  p_area_dka numeric,
  p_season text,
  p_operation_type text,
  p_treatment_date date,
  p_notes text default '',
  p_bbch text default '',
  p_wind text default '',
  p_temp_c text default '',
  p_humidity text default '',
  p_yield_kg numeric default null,
  p_phi_days integer default null,
  p_water_mm numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid;
  v_item public.stock_items%rowtype;
  v_area numeric;
  v_used numeric;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Влез в профила.';
  end if;
  select client_id into v_client from public.fields where id = p_field_id;
  if v_client is null or not public.can_stock(v_client) then
    raise exception 'Нямаш достъп до тази нива.';
  end if;
  select * into v_item from public.stock_items where id = p_stock_item_id and client_id = v_client;
  if v_item.id is null then
    raise exception 'Няма такъв артикул в склада. Първо го заприходи.';
  end if;
  if p_dose is null or p_dose <= 0 then
    raise exception 'Дозата трябва да е число над 0, в % на дка.', v_item.unit;
  end if;
  v_area := coalesce(p_area_dka, (select area_dka from public.fields where id = p_field_id));
  if v_area is null or v_area <= 0 then
    raise exception 'Няма декари за изписване.';
  end if;
  v_used := round(p_dose * v_area, 3);
  if v_item.quantity < v_used then
    raise exception 'Не стига. В склада има % % , трябват %.', v_item.quantity, v_item.unit, v_used;
  end if;

  insert into public.treatments (
    field_id, season, operation_type, product, norm, treatment_date, notes, created_by,
    bbch, area_dka, wind, temp_c, humidity, yield_kg, phi_days, water_mm, stock_item_id, used_qty
  ) values (
    p_field_id,
    coalesce(nullif(btrim(p_season), ''), extract(year from p_treatment_date)::text),
    p_operation_type,
    v_item.name,
    trim(to_char(p_dose, 'FM999990.999')) || ' ' || v_item.unit || '/дка',
    p_treatment_date,
    nullif(btrim(p_notes), ''),
    auth.uid(),
    nullif(btrim(p_bbch), ''),
    v_area,
    nullif(btrim(p_wind), ''),
    nullif(btrim(p_temp_c), ''),
    nullif(btrim(p_humidity), ''),
    p_yield_kg,
    p_phi_days,
    p_water_mm,
    v_item.id,
    v_used
  ) returning id into v_id;

  update public.stock_items set quantity = quantity - v_used where id = v_item.id;
  insert into public.stock_moves (item_id, client_id, direction, quantity, field_id, treatment_id, note, created_by)
  values (v_item.id, v_client, 'out', v_used, p_field_id, v_id, 'Изписване към обработка', auth.uid());

  return v_id;
end;
$$;

create or replace function public.add_treatments_from_stock(
  p_fields jsonb,
  p_stock_item_id uuid,
  p_dose numeric,
  p_season text,
  p_operation_type text,
  p_treatment_date date,
  p_notes text default '',
  p_bbch text default '',
  p_wind text default '',
  p_temp_c text default '',
  p_humidity text default '',
  p_yield_kg numeric default null,
  p_phi_days integer default null,
  p_water_mm numeric default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid;
  v_item public.stock_items%rowtype;
  v_count int;
  v_need numeric;
  v_id uuid;
  rec record;
begin
  if auth.uid() is null then
    raise exception 'Влез в профила.';
  end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'array' or jsonb_array_length(p_fields) = 0 then
    raise exception 'Няма нива.';
  end if;
  if nullif(btrim(p_operation_type), '') is null then
    raise exception 'Избери обработка.';
  end if;

  select f.client_id into v_client
  from jsonb_array_elements(p_fields) elem
  join public.fields f on f.id = (elem->>'id')::uuid
  limit 1;
  if v_client is null or not public.can_stock(v_client) then
    raise exception 'Нямаш достъп до тази нива.';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_fields) elem
    left join public.fields f on f.id = (elem->>'id')::uuid and f.client_id = v_client
    where f.id is null
  ) then
    raise exception 'Има нива извън това стопанство.';
  end if;

  select * into v_item from public.stock_items where id = p_stock_item_id and client_id = v_client;
  if v_item.id is null then
    raise exception 'Няма такъв артикул в склада. Първо го заприходи.';
  end if;
  if p_dose is null or p_dose <= 0 then
    raise exception 'Дозата трябва да е число над 0, в % на дка.', v_item.unit;
  end if;

  select count(*), coalesce(sum(used), 0)
  into v_count, v_need
  from (
    select distinct on (f.id)
      round(p_dose * coalesce(nullif(elem->>'area', '')::numeric, f.area_dka), 3) as used
    from jsonb_array_elements(p_fields) elem
    join public.fields f on f.id = (elem->>'id')::uuid and f.client_id = v_client
    order by f.id
  ) rows;
  if v_count = 0 then
    raise exception 'Няма нива.';
  end if;
  if exists (
    select 1
    from (
      select distinct on (f.id)
        coalesce(nullif(elem->>'area', '')::numeric, f.area_dka) as area
      from jsonb_array_elements(p_fields) elem
      join public.fields f on f.id = (elem->>'id')::uuid and f.client_id = v_client
      order by f.id
    ) rows
    where area is null or area <= 0
  ) then
    raise exception 'Няма декари за изписване.';
  end if;
  if v_item.quantity < v_need then
    raise exception 'Не стига. В склада има % % , трябват %.', v_item.quantity, v_item.unit, v_need;
  end if;

  for rec in
    select f.id as field_id,
           round(p_dose * coalesce(nullif(picked.elem->>'area', '')::numeric, f.area_dka), 3) as used,
           coalesce(nullif(picked.elem->>'area', '')::numeric, f.area_dka) as area
    from (
      select distinct on ((elem->>'id')) elem
      from jsonb_array_elements(p_fields) elem
      order by (elem->>'id')
    ) picked
    join public.fields f on f.id = (picked.elem->>'id')::uuid and f.client_id = v_client
  loop
    insert into public.treatments (
      field_id, season, operation_type, product, norm, treatment_date, notes, created_by,
      bbch, area_dka, wind, temp_c, humidity, yield_kg, phi_days, water_mm, stock_item_id, used_qty
    ) values (
      rec.field_id,
      coalesce(nullif(btrim(p_season), ''), extract(year from p_treatment_date)::text),
      p_operation_type,
      v_item.name,
      trim(to_char(p_dose, 'FM999990.999')) || ' ' || v_item.unit || '/дка',
      p_treatment_date,
      nullif(btrim(p_notes), ''),
      auth.uid(),
      nullif(btrim(p_bbch), ''),
      rec.area,
      nullif(btrim(p_wind), ''),
      nullif(btrim(p_temp_c), ''),
      nullif(btrim(p_humidity), ''),
      p_yield_kg,
      p_phi_days,
      p_water_mm,
      v_item.id,
      rec.used
    ) returning id into v_id;
    insert into public.stock_moves (item_id, client_id, direction, quantity, field_id, treatment_id, note, created_by)
    values (v_item.id, v_client, 'out', rec.used, rec.field_id, v_id, 'Изписване към обработка', auth.uid());
  end loop;

  update public.stock_items set quantity = quantity - v_need where id = v_item.id;
  return v_count;
end;
$$;

create or replace function public.delete_treatment_stock(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item uuid;
  v_used numeric;
  v_field uuid;
  v_client uuid;
begin
  select stock_item_id, used_qty, field_id into v_item, v_used, v_field
  from public.treatments where id = p_id;
  if v_field is null then
    return;
  end if;
  select client_id into v_client from public.fields where id = v_field;
  if not public.can_stock(v_client) then
    raise exception 'Нямаш достъп.';
  end if;
  if v_item is not null and v_used is not null and v_used > 0 then
    update public.stock_items set quantity = quantity + v_used where id = v_item;
    insert into public.stock_moves (item_id, client_id, direction, quantity, field_id, treatment_id, note, created_by)
    values (v_item, v_client, 'in', v_used, v_field, p_id, 'Върнато при изтриване', auth.uid());
  end if;
  delete from public.treatments where id = p_id;
end;
$$;

create or replace function public.update_stock(
  p_id uuid,
  p_name text,
  p_kind text,
  p_unit text,
  p_quantity numeric,
  p_lot text default '',
  p_expires date default null,
  p_price numeric default null,
  p_invoice text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.stock_items%rowtype;
  v_name text := nullif(btrim(p_name), '');
  v_delta numeric;
  v_move uuid;
begin
  select * into v_item from public.stock_items where id = p_id;
  if v_item.id is null then
    raise exception 'Няма такъв артикул.';
  end if;
  if auth.uid() is null or not public.can_stock(v_item.client_id) then
    raise exception 'Нямаш достъп до склада.';
  end if;
  if v_name is null then
    raise exception 'Напиши име.';
  end if;
  if p_quantity is null or p_quantity < 0 then
    raise exception 'Количеството не може да е под 0.';
  end if;
  if p_kind not in ('Препарат', 'Тор', 'Семе') then
    raise exception 'Видът е препарат, тор или семе.';
  end if;
  if p_unit not in ('л', 'кг', 'бр') then
    raise exception 'Мярката е л, кг или бр.';
  end if;
  if exists (
    select 1 from public.stock_items
    where client_id = v_item.client_id
      and id <> p_id
      and lower(name) = lower(v_name)
      and unit = p_unit
      and kind = p_kind
  ) then
    raise exception 'Вече има такъв артикул в склада.';
  end if;

  update public.stock_items
  set name = v_name,
      kind = p_kind,
      unit = p_unit,
      quantity = p_quantity,
      lot = nullif(btrim(p_lot), ''),
      expires_on = p_expires
  where id = p_id;

  v_delta := p_quantity - v_item.quantity;
  if v_delta > 0 then
    insert into public.stock_moves (item_id, client_id, direction, quantity, unit_price, invoice, note, created_by)
    values (p_id, v_item.client_id, 'in', v_delta, p_price, nullif(btrim(p_invoice), ''), 'Корекция', auth.uid());
  elsif v_delta < 0 then
    insert into public.stock_moves (item_id, client_id, direction, quantity, unit_price, invoice, note, created_by)
    values (p_id, v_item.client_id, 'out', -v_delta, p_price, nullif(btrim(p_invoice), ''), 'Корекция', auth.uid());
  end if;

  select m.id into v_move
  from public.stock_moves m
  where m.item_id = p_id and m.direction = 'in'
  order by m.created_at desc
  limit 1;
  if v_move is not null then
    update public.stock_moves
    set unit_price = p_price,
        invoice = nullif(btrim(p_invoice), '')
    where id = v_move;
  end if;
end;
$$;

create or replace function public.delete_stock(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid;
begin
  select client_id into v_client from public.stock_items where id = p_id;
  if v_client is null then
    return;
  end if;
  if auth.uid() is null or not public.can_stock(v_client) then
    raise exception 'Нямаш достъп до склада.';
  end if;
  if exists (select 1 from public.treatments t where t.stock_item_id = p_id) then
    raise exception 'Има обработки с този артикул. Първо ги изтрий, или промени количеството.';
  end if;
  delete from public.stock_items where id = p_id;
end;
$$;

revoke all on function public.list_stock(uuid) from public;
revoke all on function public.list_stock_moves(uuid) from public;
revoke all on function public.receive_stock(uuid, text, text, text, numeric, text, date, numeric, text) from public;
revoke all on function public.add_treatment_from_stock(uuid, uuid, numeric, numeric, text, text, date, text, text, text, text, text, numeric, integer, numeric) from public;
revoke all on function public.add_treatments_from_stock(jsonb, uuid, numeric, text, text, date, text, text, text, text, text, numeric, integer, numeric) from public;
revoke all on function public.delete_treatment_stock(uuid) from public;
revoke all on function public.update_stock(uuid, text, text, text, numeric, text, date, numeric, text) from public;
revoke all on function public.delete_stock(uuid) from public;

grant execute on function public.list_stock(uuid) to authenticated;
grant execute on function public.list_stock_moves(uuid) to authenticated;
grant execute on function public.receive_stock(uuid, text, text, text, numeric, text, date, numeric, text) to authenticated;
grant execute on function public.add_treatment_from_stock(uuid, uuid, numeric, numeric, text, text, date, text, text, text, text, text, numeric, integer, numeric) to authenticated;
grant execute on function public.add_treatments_from_stock(jsonb, uuid, numeric, text, text, date, text, text, text, text, text, numeric, integer, numeric) to authenticated;
grant execute on function public.delete_treatment_stock(uuid) to authenticated;
grant execute on function public.update_stock(uuid, text, text, text, numeric, text, date, numeric, text) to authenticated;
grant execute on function public.delete_stock(uuid) to authenticated;
