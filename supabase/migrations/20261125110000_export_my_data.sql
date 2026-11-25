-- Exportar mis datos (RGPD art. 20, portabilidad) y limpieza de datos personales
-- al borrar la cuenta (art. 17).

-- Registro de exportaciones, solo para limitar el uso (3 cada 24 horas).
create table private.data_exports (
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index data_exports_user_created_idx on private.data_exports (user_id, created_at);

-- ---------------------------------------------------------------------------
-- export_my_data: todo lo que SafeBite guarda de quien la ejecuta, en JSON.
-- Sin parámetros a propósito: nunca exporta a otro usuario. Los familiares salen
-- solo para su titular. El texto libre de los avisos es del propio autor.
-- ---------------------------------------------------------------------------
create function public.export_my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'hace falta una sesión' using errcode = '42501';
  end if;

  if (
    select count(*) from private.data_exports e
    where e.user_id = v_user and e.created_at > now() - interval '24 hours'
  ) >= 3 then
    raise exception 'demasiadas exportaciones en 24 horas' using errcode = 'SB429';
  end if;
  insert into private.data_exports (user_id) values (v_user);

  select jsonb_build_object(
    'exported_at', now(),
    'account', (
      select jsonb_build_object(
        'email', u.email,
        'role', p.role,
        'display_name', p.display_name,
        'plan', p.plan,
        'terms_accepted_at', p.terms_accepted_at,
        'health_data_consent_at', p.health_data_consent_at,
        'created_at', p.created_at
      )
      from public.profiles p
      join auth.users u on u.id = p.id
      where p.id = v_user
    ),
    'allergens', coalesce((
      select jsonb_agg(a.allergen order by a.allergen)
      from public.user_allergens a where a.user_id = v_user
    ), '[]'::jsonb),
    'family_members', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'name', m.name,
          'guardian_confirmed_at', m.guardian_confirmed_at,
          'created_at', m.created_at,
          'allergens', coalesce((
            select jsonb_agg(fa.allergen order by fa.allergen)
            from public.family_member_allergens fa where fa.member_id = m.id
          ), '[]'::jsonb)
        ) order by m.created_at
      )
      from public.family_members m where m.user_id = v_user
    ), '[]'::jsonb),
    'restaurant_requests', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'restaurant_name', q.restaurant_name,
          'city', q.city,
          'status', q.status,
          'created_at', q.created_at
        ) order by q.created_at
      )
      from public.restaurant_requests q where q.user_id = v_user
    ), '[]'::jsonb),
    'reports', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'restaurant', r.name,
          'dish', d.name,
          'reason', m.reason,
          'details', m.details,
          'status', m.status,
          'created_at', m.created_at
        ) order by m.created_at
      )
      from public.menu_reports m
      join public.restaurants r on r.id = m.restaurant_id
      left join public.dishes d on d.id = m.dish_id
      where m.reporter_id = v_user
    ), '[]'::jsonb),
    'restaurants', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'name', r.name,
          'slug', r.slug,
          'city', r.city,
          'address', r.address,
          'phone', r.phone,
          'contact_email', r.contact_email,
          'published', r.published,
          'verification_status', r.verification_status,
          'created_at', r.created_at,
          'dishes', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'name', d.name,
                'description', d.description,
                'price_cents', d.price_cents,
                'category', d.category,
                'ingredients', d.ingredients,
                'is_active', d.is_active,
                'declarations', coalesce((
                  select jsonb_agg(
                    jsonb_build_object('allergen', da.allergen, 'level', da.level)
                    order by da.allergen
                  )
                  from public.dish_allergens da where da.dish_id = d.id
                ), '[]'::jsonb)
              ) order by d.sort_order, d.created_at
            )
            from public.dishes d where d.restaurant_id = r.id
          ), '[]'::jsonb)
        ) order by r.created_at
      )
      from public.restaurants r where r.owner_id = v_user
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.export_my_data() from public, anon, authenticated;
grant execute on function public.export_my_data() to authenticated;

-- ---------------------------------------------------------------------------
-- delete_own_account: además del borrado en cascada, los avisos que escribió se
-- conservan sin su texto libre (puede contener datos de salud) y el historial de
-- cartas deja de llevar su identificador. El historial se limpia DESPUÉS de
-- borrar: el propio borrado en cascada de sus restaurantes lo escribe a su nombre.
-- ---------------------------------------------------------------------------
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then
    raise exception 'no hay sesión' using errcode = '42501';
  end if;

  update public.menu_reports set details = null where reporter_id = current_user_id;

  delete from auth.users where id = current_user_id;

  update public.menu_audit_log set actor_id = null where actor_id = current_user_id;
end;
$$;

revoke all on function public.delete_own_account() from public, anon, authenticated;
grant execute on function public.delete_own_account() to authenticated;
