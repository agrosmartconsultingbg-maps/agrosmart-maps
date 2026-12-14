-- Прекратен план излиза от лентата и остава в историята с досегашното изпълнение.
-- Изпълнението може да мине 100%.

alter table public.plans
  add column if not exists status text not null default 'active',
  add column if not exists ended_at timestamptz,
  add column if not exists ended_done_dka numeric,
  add column if not exists ended_planned_dka numeric;

create or replace function public.stop_plan(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid;
  v_planned numeric;
  v_done numeric;
begin
  select client_id into v_client from public.plans where id = p_id;
  if v_client is null then
    raise exception 'Няма такъв план.';
  end if;
  if auth.uid() is null or not public.can_stock(v_client) then
    raise exception 'Нямаш достъп.';
  end if;

  select
    round(coalesce(sum(blocks.area), 0), 2),
    round(coalesce(sum(blocks.used), 0), 2)
  into v_planned, v_done
  from public.plans p
  left join lateral (
    select coalesce(f.area_dka, 0) as area,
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
  where p.id = p_id
  group by p.id;

  update public.plans
  set status = 'stopped',
      ended_at = now(),
      ended_planned_dka = coalesce(v_planned, 0),
      ended_done_dka = coalesce(v_done, 0)
  where id = p_id;
end;
$$;

drop function if exists public.list_stopped_plans(uuid, text);

create function public.list_stopped_plans(p_client_id uuid, p_season text)
returns table (
  id uuid,
  operation_type text,
  product text,
  planned_dka numeric,
  done_dka numeric,
  ended_at timestamptz,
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
         coalesce(p.ended_planned_dka, 0) as planned_dka,
         coalesce(p.ended_done_dka, 0) as done_dka,
         p.ended_at,
         coalesce(
           jsonb_agg(
             jsonb_build_object(
               'field_id', f.id,
               'name', f.name,
               'local_name', f.local_name,
               'area_dka', round(coalesce(f.area_dka, 0), 2),
               'done_dka', 0
             )
             order by coalesce(nullif(btrim(f.local_name), ''), f.name, '')
           ) filter (where f.id is not null),
           '[]'::jsonb
         ) as blocks
  from public.plans p
  left join public.plan_blocks pb on pb.plan_id = p.id
  left join public.fields f on f.id = pb.field_id
  where p.client_id = p_client_id
    and public.can_stock(p_client_id)
    and p.status = 'stopped'
    and (p_season is null or btrim(p_season) = '' or p.season = p_season)
  group by p.id, p.operation_type, p.product, p.ended_planned_dka, p.ended_done_dka, p.ended_at
  order by p.ended_at desc nulls last;
$$;

revoke all on function public.stop_plan(uuid) from public;
revoke all on function public.list_stopped_plans(uuid, text) from public;
grant execute on function public.stop_plan(uuid) to authenticated;
grant execute on function public.list_stopped_plans(uuid, text) to authenticated;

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

