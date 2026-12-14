-- Планове за обработка: блокове, вид работа и прогрес по записаните декари.

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  season text not null default '',
  operation_type text not null,
  stock_item_id uuid references public.stock_items (id) on delete set null,
  product text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists public.plan_blocks (
  plan_id uuid not null references public.plans (id) on delete cascade,
  field_id uuid not null references public.fields (id) on delete cascade,
  primary key (plan_id, field_id)
);

create index if not exists plans_client_season_idx on public.plans (client_id, season);
create index if not exists plan_blocks_field_idx on public.plan_blocks (field_id);

alter table public.plans enable row level security;
alter table public.plan_blocks enable row level security;

drop policy if exists plans_read on public.plans;
create policy plans_read on public.plans for select to authenticated
  using (public.can_stock(client_id));

drop policy if exists plan_blocks_read on public.plan_blocks;
create policy plan_blocks_read on public.plan_blocks for select to authenticated
  using (exists (
    select 1 from public.plans p
    where p.id = plan_blocks.plan_id and public.can_stock(p.client_id)
  ));

create or replace function public.create_plan(
  p_client_id uuid,
  p_season text,
  p_operation_type text,
  p_stock_item_id uuid,
  p_field_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_operation text := nullif(btrim(p_operation_type), '');
  v_product text;
  v_count int;
begin
  if auth.uid() is null or not public.can_stock(p_client_id) then
    raise exception 'Нямаш достъп до това стопанство.';
  end if;
  if v_operation is null then
    raise exception 'Избери обработка.';
  end if;
  if p_field_ids is not null and cardinality(p_field_ids) > 0 and exists (
    select 1 from unnest(p_field_ids) as fid
    where not exists (
      select 1 from public.fields f where f.id = fid and f.client_id = p_client_id
    )
  ) then
    raise exception 'Има блок, който не е от това стопанство.';
  end if;
  if p_stock_item_id is not null then
    select name into v_product
    from public.stock_items
    where id = p_stock_item_id and client_id = p_client_id;
    if v_product is null then
      raise exception 'Няма такъв артикул в склада.';
    end if;
  end if;

  insert into public.plans (client_id, season, operation_type, stock_item_id, product, created_by)
  values (p_client_id, coalesce(btrim(p_season), ''), v_operation, p_stock_item_id, v_product, auth.uid())
  returning id into v_id;

  if p_field_ids is not null and cardinality(p_field_ids) > 0 then
    insert into public.plan_blocks (plan_id, field_id)
    select v_id, fid
    from (select distinct unnest(p_field_ids) as fid) blocks;

    get diagnostics v_count = row_count;
    if v_count = 0 then
      raise exception 'Не влезе нито един блок.';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_plan(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid;
begin
  select client_id into v_client from public.plans where id = p_id;
  if v_client is null then
    return;
  end if;
  if not public.can_stock(v_client) then
    raise exception 'Нямаш достъп.';
  end if;
  delete from public.plans where id = p_id;
end;
$$;

create or replace function public.add_plan_block(p_plan_id uuid, p_field_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid;
  v_count int;
begin
  select client_id into v_client from public.plans where id = p_plan_id;
  if v_client is null then
    raise exception 'Няма такъв план.';
  end if;
  if auth.uid() is null or not public.can_stock(v_client) then
    raise exception 'Нямаш достъп.';
  end if;
  if not exists (
    select 1 from public.fields f where f.id = p_field_id and f.client_id = v_client
  ) then
    raise exception 'Нивата не е от това стопанство.';
  end if;
  insert into public.plan_blocks (plan_id, field_id)
  values (p_plan_id, p_field_id)
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

create or replace function public.remove_plan_block(p_plan_id uuid, p_field_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid;
begin
  select client_id into v_client from public.plans where id = p_plan_id;
  if v_client is null then
    raise exception 'Няма такъв план.';
  end if;
  if auth.uid() is null or not public.can_stock(v_client) then
    raise exception 'Нямаш достъп.';
  end if;
  delete from public.plan_blocks
  where plan_id = p_plan_id and field_id = p_field_id;
end;
$$;

drop function if exists public.list_plans(uuid, text);

create function public.list_plans(p_client_id uuid, p_season text)
returns table (
  id uuid,
  operation_type text,
  product text,
  planned_dka numeric,
  done_dka numeric,
  blocks jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id,
         p.operation_type,
         p.product,
         round(coalesce(sum(blocks.area), 0), 2) as planned_dka,
         round(coalesce(sum(blocks.used), 0), 2) as done_dka,
         coalesce(
           jsonb_agg(
             jsonb_build_object(
               'field_id', blocks.field_id,
               'name', blocks.name,
               'local_name', blocks.local_name,
               'area_dka', round(blocks.area, 2),
               'done_dka', round(blocks.used, 2)
             )
             order by blocks.label
           ) filter (where blocks.field_id is not null),
           '[]'::jsonb
         ) as blocks
  from public.plans p
  left join lateral (
    select f.id as field_id,
           f.name,
           f.local_name,
           coalesce(nullif(btrim(f.local_name), ''), f.name, '') as label,
           coalesce(f.area_dka, 0) as area,
           coalesce((
             select sum(coalesce(t.area_dka, f.area_dka, 0))
             from public.treatments t
             where t.field_id = f.id
               and t.season = p.season
               and t.operation_type = p.operation_type
               and (
                 p.stock_item_id is null
                 or t.stock_item_id = p.stock_item_id
                 or (p.product is not null and t.product = p.product)
               )
           ), 0) as used
    from public.plan_blocks pb
    join public.fields f on f.id = pb.field_id
    where pb.plan_id = p.id
  ) blocks on true
  where p.client_id = p_client_id
    and public.can_stock(p_client_id)
    and coalesce(p.status, 'active') <> 'stopped'
    and (p_season is null or btrim(p_season) = '' or p.season = p_season)
  group by p.id, p.operation_type, p.product, p.created_at
  order by p.created_at desc;
$$;

revoke all on function public.create_plan(uuid, text, text, uuid, uuid[]) from public;
revoke all on function public.delete_plan(uuid) from public;
revoke all on function public.add_plan_block(uuid, uuid) from public;
revoke all on function public.remove_plan_block(uuid, uuid) from public;
revoke all on function public.list_plans(uuid, text) from public;
grant execute on function public.create_plan(uuid, text, text, uuid, uuid[]) to authenticated;
grant execute on function public.delete_plan(uuid) to authenticated;
grant execute on function public.add_plan_block(uuid, uuid) to authenticated;
grant execute on function public.remove_plan_block(uuid, uuid) to authenticated;
grant execute on function public.list_plans(uuid, text) to authenticated;
