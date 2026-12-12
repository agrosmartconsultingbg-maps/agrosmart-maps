-- Подробен отчет: всички полета на обработката/визитата и данните на нивата.

drop function if exists public.farm_report(uuid);
drop function if exists public.year_report(uuid, text);

create or replace function public.farm_report(p_client_id uuid)
returns table (
  kind text,
  block text,
  local_name text,
  block_code text,
  area_dka numeric,
  crop text,
  variety text,
  previous_crop text,
  crop_season text,
  sowing_date date,
  season text,
  event_date date,
  detail text,
  product text,
  norm text,
  treated_dka numeric,
  bbch text,
  wind text,
  temp_c text,
  humidity text,
  yield_kg numeric,
  phi_days integer,
  water_mm numeric,
  used_qty numeric,
  observation text,
  recommendation text,
  notes text,
  photos integer,
  who text
)
language sql
stable
security definer
set search_path = public
as $$
  select 'treatment',
         f.name,
         f.local_name,
         f.block_code,
         f.area_dka,
         coalesce(fs.crop, f.crop),
         coalesce(fs.variety, f.variety),
         f.previous_crop,
         coalesce(fs.season, f.crop_season),
         coalesce(fs.sowing_date, f.sowing_date),
         t.season,
         t.treatment_date,
         t.operation_type,
         t.product,
         t.norm,
         t.area_dka,
         t.bbch,
         t.wind,
         t.temp_c,
         t.humidity,
         t.yield_kg,
         t.phi_days,
         t.water_mm,
         t.used_qty,
         null,
         null,
         t.notes,
         coalesce(cardinality(t.photos), 0),
         coalesce(m.label, p.full_name, p.email)
  from public.treatments t
  join public.fields f on f.id = t.field_id
  left join public.field_seasons fs on fs.field_id = f.id and fs.season = t.season
  left join public.profiles p on p.id = t.created_by
  left join public.client_members m on m.user_id = t.created_by and m.client_id = f.client_id
  where f.client_id = p_client_id and (public.is_admin() or public.owns_client(p_client_id))
  union all
  select 'visit',
         f.name,
         f.local_name,
         f.block_code,
         f.area_dka,
         coalesce(fs.crop, f.crop),
         coalesce(fs.variety, f.variety),
         f.previous_crop,
         coalesce(fs.season, f.crop_season),
         coalesce(fs.sowing_date, f.sowing_date),
         v.season,
         v.visit_date,
         v.observation,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         v.observation,
         v.recommendation,
         null,
         coalesce(cardinality(v.photos), 0),
         coalesce(m.label, p.full_name, p.email)
  from public.visits v
  join public.fields f on f.id = v.field_id
  left join public.field_seasons fs on fs.field_id = f.id and fs.season = v.season
  left join public.profiles p on p.id = v.created_by
  left join public.client_members m on m.user_id = v.created_by and m.client_id = f.client_id
  where f.client_id = p_client_id and (public.is_admin() or public.owns_client(p_client_id))
  union all
  select 'soil',
         f.name,
         f.local_name,
         f.block_code,
         f.area_dka,
         f.crop,
         f.variety,
         f.previous_crop,
         f.crop_season,
         f.sowing_date,
         f.crop_season,
         s.sample_date,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         concat_ws(', ',
           case when s.ph is not null then 'pH ' || s.ph end,
           case when s.nitrogen is not null then 'N ' || s.nitrogen end,
           case when s.phosphorus is not null then 'P ' || s.phosphorus end,
           case when s.potassium is not null then 'K ' || s.potassium end,
           case when s.organic is not null then 'орг. ' || s.organic end),
         case when s.pdf_path is not null then 1 else 0 end,
         coalesce(m.label, p.full_name, p.email)
  from public.soil_analyses s
  join public.fields f on f.id = s.field_id
  left join public.profiles p on p.id = s.created_by
  left join public.client_members m on m.user_id = s.created_by and m.client_id = f.client_id
  where f.client_id = p_client_id and (public.is_admin() or public.owns_client(p_client_id))
  order by 2, 12 desc;
$$;

create or replace function public.year_report(p_client_id uuid, p_season text)
returns table (
  kind text,
  block text,
  local_name text,
  block_code text,
  area_dka numeric,
  crop text,
  variety text,
  previous_crop text,
  crop_season text,
  sowing_date date,
  season text,
  event_date date,
  detail text,
  product text,
  norm text,
  treated_dka numeric,
  bbch text,
  wind text,
  temp_c text,
  humidity text,
  yield_kg numeric,
  phi_days integer,
  water_mm numeric,
  used_qty numeric,
  observation text,
  recommendation text,
  notes text,
  photos integer,
  who text
)
language sql
stable
security definer
set search_path = public
as $$
  select 'culture',
         f.name,
         f.local_name,
         f.block_code,
         f.area_dka,
         fs.crop,
         fs.variety,
         f.previous_crop,
         fs.season,
         fs.sowing_date,
         fs.season,
         fs.sowing_date,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         0,
         null
  from public.field_seasons fs
  join public.fields f on f.id = fs.field_id
  where f.client_id = p_client_id and fs.season = trim(p_season)
    and (public.is_admin() or public.owns_client(p_client_id))
  union all
  select 'treatment',
         f.name,
         f.local_name,
         f.block_code,
         f.area_dka,
         coalesce(fs.crop, f.crop),
         coalesce(fs.variety, f.variety),
         f.previous_crop,
         coalesce(fs.season, f.crop_season),
         coalesce(fs.sowing_date, f.sowing_date),
         t.season,
         t.treatment_date,
         t.operation_type,
         t.product,
         t.norm,
         t.area_dka,
         t.bbch,
         t.wind,
         t.temp_c,
         t.humidity,
         t.yield_kg,
         t.phi_days,
         t.water_mm,
         t.used_qty,
         null,
         null,
         t.notes,
         coalesce(cardinality(t.photos), 0),
         coalesce(m.label, p.full_name, p.email)
  from public.treatments t
  join public.fields f on f.id = t.field_id
  left join public.field_seasons fs on fs.field_id = f.id and fs.season = t.season
  left join public.profiles p on p.id = t.created_by
  left join public.client_members m on m.user_id = t.created_by and m.client_id = f.client_id
  where f.client_id = p_client_id and t.season = trim(p_season)
    and (public.is_admin() or public.owns_client(p_client_id))
  union all
  select 'visit',
         f.name,
         f.local_name,
         f.block_code,
         f.area_dka,
         coalesce(fs.crop, f.crop),
         coalesce(fs.variety, f.variety),
         f.previous_crop,
         coalesce(fs.season, f.crop_season),
         coalesce(fs.sowing_date, f.sowing_date),
         v.season,
         v.visit_date,
         v.observation,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         v.observation,
         v.recommendation,
         null,
         coalesce(cardinality(v.photos), 0),
         coalesce(m.label, p.full_name, p.email)
  from public.visits v
  join public.fields f on f.id = v.field_id
  left join public.field_seasons fs on fs.field_id = f.id and fs.season = v.season
  left join public.profiles p on p.id = v.created_by
  left join public.client_members m on m.user_id = v.created_by and m.client_id = f.client_id
  where f.client_id = p_client_id and v.season = trim(p_season)
    and (public.is_admin() or public.owns_client(p_client_id))
  union all
  select 'soil',
         f.name,
         f.local_name,
         f.block_code,
         f.area_dka,
         f.crop,
         f.variety,
         f.previous_crop,
         f.crop_season,
         f.sowing_date,
         trim(p_season),
         s.sample_date,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         null,
         concat_ws(', ',
           case when s.ph is not null then 'pH ' || s.ph end,
           case when s.nitrogen is not null then 'N ' || s.nitrogen end,
           case when s.phosphorus is not null then 'P ' || s.phosphorus end,
           case when s.potassium is not null then 'K ' || s.potassium end,
           case when s.organic is not null then 'орг. ' || s.organic end),
         case when s.pdf_path is not null then 1 else 0 end,
         coalesce(m.label, p.full_name, p.email)
  from public.soil_analyses s
  join public.fields f on f.id = s.field_id
  left join public.profiles p on p.id = s.created_by
  left join public.client_members m on m.user_id = s.created_by and m.client_id = f.client_id
  where f.client_id = p_client_id
    and (extract(year from s.sample_date)::text = trim(p_season)
      or trim(p_season) like extract(year from s.sample_date)::text || '%'
      or f.crop_season = trim(p_season))
    and (public.is_admin() or public.owns_client(p_client_id))
  order by 2, 12;
$$;

revoke all on function public.farm_report(uuid) from public;
revoke all on function public.year_report(uuid, text) from public;
grant execute on function public.farm_report(uuid) to authenticated;
grant execute on function public.year_report(uuid, text) to authenticated;
notify pgrst, 'reload schema';
