-- Exportar mis datos (RGPD art. 20) y limpieza al borrar la cuenta.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- U1 y U2 comensales, O y P dueños, U3 para el límite, Z reportero y dueño que se dará de baja.
insert into auth.users (id, email, raw_user_meta_data) values
  ('a1000000-1700-0000-0000-000000000000', 'u1@export.test', '{}'),
  ('a2000000-1700-0000-0000-000000000000', 'u2@export.test', '{}'),
  ('a3000000-1700-0000-0000-000000000000', 'u3@export.test', '{}'),
  ('0a000000-1700-0000-0000-000000000000', 'o@export.test', '{"role": "restaurant_owner", "accepted_terms": true}'),
  ('0b000000-1700-0000-0000-000000000000', 'p@export.test', '{"role": "restaurant_owner", "accepted_terms": true}'),
  ('ff000000-1700-0000-0000-000000000000', 'z@export.test', '{"role": "restaurant_owner", "accepted_terms": true}');

update public.profiles set health_data_consent_at = now()
  where id in ('a1000000-1700-0000-0000-000000000000', 'a2000000-1700-0000-0000-000000000000');
insert into public.user_allergens (user_id, allergen) values
  ('a1000000-1700-0000-0000-000000000000', 'gluten'),
  ('a1000000-1700-0000-0000-000000000000', 'milk'),
  ('a2000000-1700-0000-0000-000000000000', 'peanuts');
insert into public.family_members (id, user_id, name, guardian_confirmed_at) values
  ('f1000000-1700-0000-0000-000000000000', 'a1000000-1700-0000-0000-000000000000', 'Hijo de U1', now()),
  ('f2000000-1700-0000-0000-000000000000', 'a2000000-1700-0000-0000-000000000000', 'Familiar de U2', now());
insert into public.family_member_allergens (member_id, allergen) values
  ('f1000000-1700-0000-0000-000000000000', 'peanuts'),
  ('f2000000-1700-0000-0000-000000000000', 'soybeans');
insert into public.restaurant_requests (user_id, restaurant_name, city) values
  ('a1000000-1700-0000-0000-000000000000', 'Bar Pepe', 'Madrid'),
  ('a2000000-1700-0000-0000-000000000000', 'Bar de U2', 'Sevilla');

insert into public.restaurants (id, owner_id, name, slug, city, published, verification_status) values
  ('aa000000-1700-0000-0000-000000000000', '0a000000-1700-0000-0000-000000000000', 'Casa Export', 'casa-export', 'Madrid', true, 'verified'),
  ('bb000000-1700-0000-0000-000000000000', '0b000000-1700-0000-0000-000000000000', 'Casa de P', 'casa-de-p-export', 'Madrid', true, 'verified'),
  ('ff100000-1700-0000-0000-000000000000', 'ff000000-1700-0000-0000-000000000000', 'Casa de Z', 'casa-de-z-export', 'Madrid', true, 'verified');
insert into public.dishes (id, restaurant_id, name) values
  ('d1000000-1700-0000-0000-000000000000', 'aa000000-1700-0000-0000-000000000000', 'Plato Export'),
  ('d2000000-1700-0000-0000-000000000000', 'bb000000-1700-0000-0000-000000000000', 'Plato de P');
insert into public.dish_allergens (dish_id, allergen, level) values
  ('d1000000-1700-0000-0000-000000000000', 'gluten', 'contains');

-- Un aviso de U1 con texto libre y otro de Z (que se dará de baja) sobre un plato de P.
insert into public.menu_reports (reporter_id, restaurant_id, dish_id, reason, details) values
  ('a1000000-1700-0000-0000-000000000000', 'aa000000-1700-0000-0000-000000000000',
   'd1000000-1700-0000-0000-000000000000', 'missing_allergen', 'texto de U1'),
  ('ff000000-1700-0000-0000-000000000000', 'bb000000-1700-0000-0000-000000000000',
   'd2000000-1700-0000-0000-000000000000', 'other', 'secreto de Z');

-- Z (dueño) cambia un plato de su restaurante: el historial recoge a Z como actor.
set local request.jwt.claims = '{"sub": "ff000000-1700-0000-0000-000000000000", "role": "authenticated"}';
insert into public.dishes (id, restaurant_id, name) values
  ('d3000000-1700-0000-0000-000000000000', 'ff100000-1700-0000-0000-000000000000', 'Plato de Z');

-- --- Sin sesión ----------------------------------------------------------------------
set local request.jwt.claims = '{"role": "anon"}';
set local role anon;
select throws_ok($$ select public.export_my_data() $$, '42501', null,
  'Sin sesión no se puede exportar');
reset role;

-- --- Exportaciones: se guardan en tablas temporales para no gastar el límite ---------
create temporary table exports (who text, j jsonb);
grant all on exports to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub": "a1000000-1700-0000-0000-000000000000", "role": "authenticated"}';
insert into exports select 'u1', public.export_my_data();
set local request.jwt.claims = '{"sub": "0a000000-1700-0000-0000-000000000000", "role": "authenticated"}';
insert into exports select 'owner', public.export_my_data();
reset role;

select is((select j -> 'account' ->> 'email' from exports where who = 'u1'),
  'u1@export.test', 'La exportación lleva el email de la cuenta');
select is((select j -> 'allergens' from exports where who = 'u1'),
  '["gluten", "milk"]'::jsonb, 'Lleva las alergias propias');
select is(
  (select j -> 'family_members' -> 0 -> 'allergens' from exports where who = 'u1'),
  '["peanuts"]'::jsonb, 'Lleva los familiares con sus alergias');
select is(
  (select j -> 'family_members' -> 0 ->> 'name' from exports where who = 'u1'),
  'Hijo de U1', 'El familiar es el suyo');
select is(
  (select j -> 'restaurant_requests' -> 0 ->> 'restaurant_name' from exports where who = 'u1'),
  'Bar Pepe', 'Lleva sus solicitudes de restaurantes');
select is(
  (select j -> 'reports' -> 0 ->> 'details' from exports where who = 'u1'),
  'texto de U1', 'Lleva sus avisos, con el texto libre que escribió');
select is((select jsonb_array_length(j -> 'restaurants') from exports where who = 'u1'),
  0, 'Un comensal no tiene restaurantes en su exportación');
select ok(
  (select position('u2@export.test' in j::text) = 0
      and position('Familiar de U2' in j::text) = 0
      and position('Bar de U2' in j::text) = 0
      and position('peanuts' in (j -> 'allergens')::text) = 0
    from exports where who = 'u1'),
  'No aparece nada de otro usuario');

select is((select j -> 'restaurants' -> 0 ->> 'name' from exports where who = 'owner'),
  'Casa Export', 'Un dueño recibe sus restaurantes');
select is(
  (select j -> 'restaurants' -> 0 -> 'dishes' -> 0 -> 'declarations' -> 0 ->> 'allergen'
     from exports where who = 'owner'),
  'gluten', 'Con sus platos y declaraciones');
select ok(
  (select position('Casa de P' in j::text) = 0 and position('Plato de P' in j::text) = 0
    from exports where who = 'owner'),
  'Y nada de los restaurantes de otros dueños');

-- --- Límite: 3 exportaciones cada 24 horas -------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "a3000000-1700-0000-0000-000000000000", "role": "authenticated"}';
select lives_ok($$ select public.export_my_data() $$, 'Primera exportación del día');
select lives_ok($$ select public.export_my_data() $$, 'Segunda exportación del día');
select lives_ok($$ select public.export_my_data() $$, 'Tercera exportación del día');
select throws_ok($$ select public.export_my_data() $$, 'SB429', null,
  'La cuarta exportación en 24 horas se rechaza con SB429');
set local request.jwt.claims = '{"sub": "a1000000-1700-0000-0000-000000000000", "role": "authenticated"}';
select lives_ok($$ select public.export_my_data() $$, 'El límite es por usuario');

-- --- Borrar la cuenta: el aviso y el historial se conservan sin datos personales ------
set local request.jwt.claims = '{"sub": "ff000000-1700-0000-0000-000000000000", "role": "authenticated"}';
select lives_ok($$ select public.delete_own_account() $$, 'Z borra su cuenta');
reset role;
select is(
  (select count(*)::int from public.menu_reports
    where dish_id = 'd2000000-1700-0000-0000-000000000000' and reporter_id is null and details is null),
  1, 'Su aviso se conserva, sin autor y sin el texto libre');
select is(
  (select count(*)::int from public.menu_audit_log
    where actor_id = 'ff000000-1700-0000-0000-000000000000'),
  0, 'En el historial de cartas ya no consta su identificador');
select cmp_ok(
  (select count(*)::int from public.menu_audit_log
    where restaurant_id = 'ff100000-1700-0000-0000-000000000000'),
  '>', 0, 'Pero el historial de su restaurante se conserva');

select * from finish();
rollback;
