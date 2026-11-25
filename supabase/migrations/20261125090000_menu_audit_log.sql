-- Registro inalterable de cambios en la carta.
--
-- Cada alta, cambio o baja de un plato y de sus declaraciones de alérgenos deja
-- una fila: quién, cuándo y cómo era antes. Lo escriben solo los triggers; el
-- dueño únicamente lo lee. No lleva claves foráneas a propósito: el historial
-- sobrevive al borrado del restaurante, del plato o de la cuenta (actor_id se
-- anula en delete_own_account).

create table public.menu_audit_log (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  restaurant_name text,
  dish_id uuid,
  dish_name text,
  actor_id uuid,
  actor_kind text not null check (actor_kind in ('owner', 'admin', 'system')),
  action text not null check (action in ('create', 'update', 'delete')),
  field text not null check (field in ('dish', 'allergen')),
  allergen public.allergen,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz not null default now()
);
alter table public.menu_audit_log enable row level security;

-- Supabase da permisos por defecto a anon y authenticated: se retiran todos.
revoke all on public.menu_audit_log from anon, authenticated;
grant select on public.menu_audit_log to authenticated;

create index menu_audit_log_restaurant_created_idx
  on public.menu_audit_log (restaurant_id, created_at desc);
create index menu_audit_log_created_idx on public.menu_audit_log (created_at);

create policy "menu_audit_log: el propietario lee el historial de sus restaurantes"
  on public.menu_audit_log for select to authenticated
  using ((select private.owns_restaurant(restaurant_id)));

-- ---------------------------------------------------------------------------
-- Quién hace el cambio: sin sesión (rol de servicio, migraciones) es «system».
-- ---------------------------------------------------------------------------
create function private.audit_actor_kind()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then 'system'
    when (select private.current_user_role())::text = 'admin' then 'admin'
    else 'owner'
  end;
$$;
revoke all on function private.audit_actor_kind() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Platos. Se comparan todas las columnas salvo las que no cambian lo que ve el
-- comensal (orden, fechas) ni las propuestas de la IA, que aún no cuentan.
-- ---------------------------------------------------------------------------
create function private.audit_dish_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ignored constant text[] :=
    array['id', 'restaurant_id', 'created_at', 'updated_at', 'sort_order', 'allergen_suggestions'];
  v_old jsonb;
  v_new jsonb;
  v_restaurant_id uuid := case when tg_op = 'DELETE' then old.restaurant_id else new.restaurant_id end;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new) - ignored;
  elsif tg_op = 'DELETE' then
    v_old := to_jsonb(old) - ignored;
  else
    select jsonb_object_agg(n.key, o.value), jsonb_object_agg(n.key, n.value)
      into v_old, v_new
    from jsonb_each(to_jsonb(new) - ignored) n
    join jsonb_each(to_jsonb(old) - ignored) o on o.key = n.key
    where n.value is distinct from o.value;
    -- Nada que merezca registro (p. ej. solo cambió el orden).
    if v_new is null then
      return null;
    end if;
  end if;

  insert into public.menu_audit_log
    (restaurant_id, restaurant_name, dish_id, dish_name, actor_id, actor_kind,
     action, field, old_value, new_value)
  values (
    v_restaurant_id,
    (select r.name from public.restaurants r where r.id = v_restaurant_id),
    case when tg_op = 'DELETE' then old.id else new.id end,
    case when tg_op = 'DELETE' then old.name else new.name end,
    (select auth.uid()),
    (select private.audit_actor_kind()),
    case tg_op when 'INSERT' then 'create' when 'UPDATE' then 'update' else 'delete' end,
    'dish',
    v_old,
    v_new
  );
  return null;
end;
$$;
revoke all on function private.audit_dish_change() from public, anon, authenticated;

create trigger dishes_audit
  after insert or update or delete on public.dishes
  for each row execute function private.audit_dish_change();

-- ---------------------------------------------------------------------------
-- Declaraciones de alérgenos. Si el plato ya no existe (borrado en cascada) no
-- se registra cada alérgeno: la baja del plato ya queda anotada.
-- ---------------------------------------------------------------------------
create function private.audit_dish_allergen_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dish_id uuid := case when tg_op = 'DELETE' then old.dish_id else new.dish_id end;
  v_allergen public.allergen := case when tg_op = 'DELETE' then old.allergen else new.allergen end;
  v_restaurant_id uuid;
  v_restaurant_name text;
  v_dish_name text;
begin
  select d.restaurant_id, r.name, d.name
    into v_restaurant_id, v_restaurant_name, v_dish_name
  from public.dishes d
  join public.restaurants r on r.id = d.restaurant_id
  where d.id = v_dish_id;

  if v_restaurant_id is null then
    return null;
  end if;

  insert into public.menu_audit_log
    (restaurant_id, restaurant_name, dish_id, dish_name, actor_id, actor_kind,
     action, field, allergen, old_value, new_value)
  values (
    v_restaurant_id,
    v_restaurant_name,
    v_dish_id,
    v_dish_name,
    (select auth.uid()),
    (select private.audit_actor_kind()),
    case tg_op when 'INSERT' then 'create' when 'UPDATE' then 'update' else 'delete' end,
    'allergen',
    v_allergen,
    case when tg_op = 'INSERT' then null else jsonb_build_object('level', old.level) end,
    case when tg_op = 'DELETE' then null else jsonb_build_object('level', new.level) end
  );
  return null;
end;
$$;
revoke all on function private.audit_dish_allergen_change() from public, anon, authenticated;

create trigger dish_allergens_audit_write
  after insert or delete on public.dish_allergens
  for each row execute function private.audit_dish_allergen_change();

create trigger dish_allergens_audit_update
  after update on public.dish_allergens
  for each row when (old.level is distinct from new.level)
  execute function private.audit_dish_allergen_change();

-- ---------------------------------------------------------------------------
-- set_dish_allergens ya no borra e inserta todo: solo toca lo que cambia, para
-- que guardar sin cambios no llene el historial de bajas y altas falsas.
-- Misma firma y mismos errores: 22023 (no es un array), 42501 (no es tu plato),
-- 22P02 (alérgeno o nivel inválido), 23502 (falta alérgeno o nivel) y 23505
-- (alérgeno repetido). Todo se valida antes de modificar nada.
-- ---------------------------------------------------------------------------
create or replace function public.set_dish_allergens(target_dish_id uuid, declarations jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_allergens public.allergen[];
  v_levels public.allergen_level[];
begin
  if declarations is null or jsonb_typeof(declarations) <> 'array' then
    raise exception 'declarations debe ser un array JSON' using errcode = '22023';
  end if;

  -- Error explícito en vez de un borrado silencioso de 0 filas.
  if not (select private.owns_dish(target_dish_id)) then
    raise exception 'plato no encontrado' using errcode = '42501';
  end if;

  select coalesce(array_agg((declaration ->> 'allergen')::public.allergen), array[]::public.allergen[]),
         coalesce(array_agg((declaration ->> 'level')::public.allergen_level), array[]::public.allergen_level[])
    into v_allergens, v_levels
  from jsonb_array_elements(declarations) as declaration;

  if exists (
    select 1 from unnest(v_allergens, v_levels) as w (allergen, level)
    where w.allergen is null or w.level is null
  ) then
    raise exception 'falta el alérgeno o el nivel' using errcode = '23502';
  end if;

  if exists (
    select 1 from unnest(v_allergens) as a (allergen) group by a.allergen having count(*) > 1
  ) then
    raise exception 'alérgeno repetido' using errcode = '23505';
  end if;

  delete from public.dish_allergens da
  where da.dish_id = target_dish_id and da.allergen <> all (v_allergens);

  insert into public.dish_allergens (dish_id, allergen, level)
  select target_dish_id, w.allergen, w.level
  from unnest(v_allergens, v_levels) as w (allergen, level)
  on conflict (dish_id, allergen) do update set level = excluded.level
  where public.dish_allergens.level is distinct from excluded.level;
end;
$$;

-- ---------------------------------------------------------------------------
-- Conservación: 3 años (plazo provisional, a confirmar con asesoría legal).
-- ---------------------------------------------------------------------------
create function private.purge_menu_audit_log()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.menu_audit_log where created_at < now() - interval '3 years';
$$;
revoke all on function private.purge_menu_audit_log() from public, anon, authenticated;

-- La limpieza diaria usa pg_cron cuando la extensión está disponible.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule(
      'purge-menu-audit-log', '0 4 * * *', 'select private.purge_menu_audit_log()'
    );
  end if;
end;
$$;
