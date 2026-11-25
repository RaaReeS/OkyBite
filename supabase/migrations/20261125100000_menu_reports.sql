-- Avisos de errores en una carta («Avisar de un error»).
--
-- El comensal avisa; el admin los gestiona (y ve el texto libre, que puede
-- contener datos de salud); el restaurante solo ve un aviso anónimo de los
-- motivos graves, sin autor ni texto. El admin puede ocultar un plato mientras
-- se revisa; el dueño no puede volver a mostrarlo.

create type public.report_reason as enum (
  'missing_allergen',
  'wrong_allergen_level',
  'dish_not_served',
  'wrong_info',
  'other'
);

create type public.report_status as enum ('open', 'resolved', 'dismissed');

-- ---------------------------------------------------------------------------
-- Plato oculto por el admin. Solo lo cambia admin_set_dish_hidden(): el dueño
-- no tiene permiso de columna para insert ni update sobre hidden_by_admin.
-- ---------------------------------------------------------------------------
alter table public.dishes add column hidden_by_admin boolean not null default false;

-- Un plato oculto por el admin no se puede borrar: si no, el dueño podría borrarlo y
-- volver a crearlo, y reaparecería en la carta pública sin que el admin lo revise.
-- El borrado en cascada del restaurante o de la cuenta no pasa por esta política.
drop policy "dishes: el propietario borra platos de sus restaurantes" on public.dishes;
create policy "dishes: el propietario borra platos visibles de sus restaurantes"
  on public.dishes for delete to authenticated
  using ((select private.owns_restaurant(restaurant_id)) and not hidden_by_admin);

create or replace view public.public_dishes
with (security_invoker = false, security_barrier = true)
as
select d.id, d.restaurant_id, d.name, d.description, d.price_cents, d.category, d.ingredients,
  d.sort_order
from public.dishes d
join public.restaurants r on r.id = d.restaurant_id
where r.published and r.verification_status = 'verified' and d.is_active
  and not d.hidden_by_admin;

create or replace view public.public_dish_allergens
with (security_invoker = false, security_barrier = true)
as
select da.dish_id, da.allergen, da.level
from public.dish_allergens da
join public.dishes d on d.id = da.dish_id
join public.restaurants r on r.id = d.restaurant_id
where r.published and r.verification_status = 'verified' and d.is_active
  and not d.hidden_by_admin;

-- ---------------------------------------------------------------------------
-- menu_reports
-- ---------------------------------------------------------------------------
create table public.menu_reports (
  id uuid primary key default gen_random_uuid(),
  -- Si el autor borra su cuenta, el aviso se conserva sin autor.
  reporter_id uuid references public.profiles (id) on delete set null,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  -- Nulo si el aviso es de toda la carta o si el plato se borró después.
  dish_id uuid references public.dishes (id) on delete set null,
  reason public.report_reason not null,
  -- Texto libre: solo lo ve el admin.
  details text check (char_length(details) <= 500),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
alter table public.menu_reports enable row level security;

-- Supabase da permisos por defecto a anon y authenticated: se retiran todos. Los
-- avisos solo se crean con create_menu_report(); cada usuario lee los suyos.
revoke all on public.menu_reports from anon, authenticated;
grant select on public.menu_reports to authenticated;

create policy "menu_reports: el autor lee sus avisos"
  on public.menu_reports for select to authenticated
  using (reporter_id = (select auth.uid()));

create index menu_reports_reporter_created_idx on public.menu_reports (reporter_id, created_at);
create index menu_reports_restaurant_status_idx on public.menu_reports (restaurant_id, status);
-- Un solo aviso abierto por usuario y plato.
create unique index menu_reports_one_open_per_dish_idx
  on public.menu_reports (reporter_id, dish_id)
  where status = 'open' and dish_id is not null and reporter_id is not null;

-- ---------------------------------------------------------------------------
-- create_menu_report: exige sesión, restaurante público (publicado y verificado)
-- y plato visible. Como mucho 5 avisos por usuario en 24 horas (SB429) y uno
-- abierto por plato (SB409).
-- ---------------------------------------------------------------------------
create function public.create_menu_report(
  p_restaurant_id uuid,
  p_dish_id uuid,
  p_reason public.report_reason,
  p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user is null then
    raise exception 'hace falta una sesión' using errcode = '42501';
  end if;
  if p_reason is null then
    raise exception 'falta el motivo' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.restaurants r
    where r.id = p_restaurant_id and r.published and r.verification_status = 'verified'
  ) then
    raise exception 'restaurante no encontrado' using errcode = 'P0002';
  end if;

  if p_dish_id is not null and not exists (
    select 1 from public.dishes d
    where d.id = p_dish_id and d.restaurant_id = p_restaurant_id
      and d.is_active and not d.hidden_by_admin
  ) then
    raise exception 'plato no encontrado' using errcode = 'P0002';
  end if;

  if p_dish_id is not null and exists (
    select 1 from public.menu_reports m
    where m.reporter_id = v_user and m.dish_id = p_dish_id and m.status = 'open'
  ) then
    raise exception 'ya hay un aviso abierto de este plato' using errcode = 'SB409';
  end if;

  if (
    select count(*) from public.menu_reports m
    where m.reporter_id = v_user and m.created_at > now() - interval '24 hours'
  ) >= 5 then
    raise exception 'demasiados avisos en 24 horas' using errcode = 'SB429';
  end if;

  insert into public.menu_reports (reporter_id, restaurant_id, dish_id, reason, details)
  values (v_user, p_restaurant_id, p_dish_id, p_reason, p_details)
  returning id into v_id;

  return v_id;
exception
  -- Dos avisos a la vez del mismo plato: gana el primero.
  when unique_violation then
    raise exception 'ya hay un aviso abierto de este plato' using errcode = 'SB409';
end;
$$;

revoke all on function public.create_menu_report(uuid, uuid, public.report_reason, text)
  from public, anon, authenticated;
grant execute on function public.create_menu_report(uuid, uuid, public.report_reason, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Aviso anónimo al restaurante: solo motivos graves, sin autor ni texto libre.
-- ---------------------------------------------------------------------------
create view public.restaurant_report_notices
with (security_invoker = false, security_barrier = true)
as
select m.restaurant_id, m.dish_id, m.reason,
  count(*)::int as open_count,
  max(m.created_at) as last_reported_at
from public.menu_reports m
where m.status = 'open'
  and m.reason in ('missing_allergen', 'wrong_allergen_level')
  and (select private.owns_restaurant(m.restaurant_id))
group by m.restaurant_id, m.dish_id, m.reason;

revoke all on public.restaurant_report_notices from public, anon, authenticated;
grant select on public.restaurant_report_notices to authenticated;

-- ---------------------------------------------------------------------------
-- Funciones del administrador (exigen rol admin y segundo paso, aal2).
-- No devuelven quién avisó, igual que las solicitudes de restaurantes.
-- ---------------------------------------------------------------------------
create function public.admin_list_reports()
returns table (
  report_id uuid,
  restaurant_id uuid,
  restaurant_name text,
  city text,
  dish_id uuid,
  dish_name text,
  reason public.report_reason,
  details text,
  status public.report_status,
  created_at timestamptz,
  dish_hidden boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  return query
  select m.id, m.restaurant_id, r.name, r.city, m.dish_id, d.name, m.reason, m.details,
    m.status, m.created_at, coalesce(d.hidden_by_admin, false)
  from public.menu_reports m
  join public.restaurants r on r.id = m.restaurant_id
  left join public.dishes d on d.id = m.dish_id
  order by case m.status when 'open' then 0 else 1 end, m.created_at desc;
end;
$$;

create function public.admin_set_report_status(p_report_id uuid, p_status public.report_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if p_report_id is null or p_status is null then
    raise exception 'faltan datos' using errcode = '22023';
  end if;

  update public.menu_reports m
  set status = p_status,
      handled_at = case when p_status = 'open' then null else now() end
  where m.id = p_report_id;

  if not found then
    raise exception 'aviso no encontrado' using errcode = 'P0002';
  end if;
end;
$$;

create function public.admin_set_dish_hidden(p_dish_id uuid, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if p_dish_id is null or p_hidden is null then
    raise exception 'faltan datos' using errcode = '22023';
  end if;

  update public.dishes d set hidden_by_admin = p_hidden where d.id = p_dish_id;

  if not found then
    raise exception 'plato no encontrado' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.admin_list_reports() from public, anon, authenticated;
revoke all on function public.admin_set_report_status(uuid, public.report_status)
  from public, anon, authenticated;
revoke all on function public.admin_set_dish_hidden(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_list_reports() to authenticated;
grant execute on function public.admin_set_report_status(uuid, public.report_status) to authenticated;
grant execute on function public.admin_set_dish_hidden(uuid, boolean) to authenticated;
