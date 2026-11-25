-- Reportes de errores en la carta, aviso anónimo al restaurante y plato oculto.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

-- O dueño (restaurante R público y verificado), P otro dueño, C1 y C2 comensales, X admin.
insert into auth.users (id, raw_user_meta_data) values
  ('0a000000-1600-0000-0000-000000000000', '{"role": "restaurant_owner", "accepted_terms": true}'),
  ('0b000000-1600-0000-0000-000000000000', '{"role": "restaurant_owner", "accepted_terms": true}'),
  ('c1000000-1600-0000-0000-000000000000', '{}'),
  ('c2000000-1600-0000-0000-000000000000', '{}'),
  ('ee000000-1600-0000-0000-000000000000', '{}');
update public.profiles set role = 'admin' where id = 'ee000000-1600-0000-0000-000000000000';

insert into public.restaurants (id, owner_id, name, slug, city, published, verification_status) values
  ('aa000000-1600-0000-0000-000000000000', '0a000000-1600-0000-0000-000000000000', 'Casa R', 'casa-r-rep', 'Madrid', true, 'verified'),
  ('bb000000-1600-0000-0000-000000000000', '0b000000-1600-0000-0000-000000000000', 'Casa P', 'casa-p-rep', 'Madrid', true, 'verified'),
  ('cc000000-1600-0000-0000-000000000000', '0a000000-1600-0000-0000-000000000000', 'Casa sin verificar', 'casa-sv-rep', 'Madrid', true, 'pending'),
  ('dd000000-1600-0000-0000-000000000000', '0a000000-1600-0000-0000-000000000000', 'Casa sin publicar', 'casa-sp-rep', 'Madrid', false, 'verified');

insert into public.dishes (id, restaurant_id, name) values
  ('d1000000-1600-0000-0000-000000000000', 'aa000000-1600-0000-0000-000000000000', 'Plato 1'),
  ('d2000000-1600-0000-0000-000000000000', 'aa000000-1600-0000-0000-000000000000', 'Plato 2'),
  ('d3000000-1600-0000-0000-000000000000', 'aa000000-1600-0000-0000-000000000000', 'Plato 3'),
  ('d4000000-1600-0000-0000-000000000000', 'aa000000-1600-0000-0000-000000000000', 'Plato 4'),
  ('d5000000-1600-0000-0000-000000000000', 'aa000000-1600-0000-0000-000000000000', 'Plato 5'),
  ('d6000000-1600-0000-0000-000000000000', 'aa000000-1600-0000-0000-000000000000', 'Plato 6'),
  ('d7000000-1600-0000-0000-000000000000', 'bb000000-1600-0000-0000-000000000000', 'Plato de P'),
  ('d8000000-1600-0000-0000-000000000000', 'cc000000-1600-0000-0000-000000000000', 'Plato sin verificar');
insert into public.dish_allergens (dish_id, allergen, level) values
  ('d1000000-1600-0000-0000-000000000000', 'gluten', 'free_from');

-- --- Comensal C1: crear reportes ---------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-1600-0000-0000-000000000000", "role": "authenticated"}';

select lives_ok(
  $$ select public.create_menu_report('aa000000-1600-0000-0000-000000000000',
       'd1000000-1600-0000-0000-000000000000', 'missing_allergen', 'Lleva pan rallado') $$,
  'Un comensal puede avisar de un error en un plato de un restaurante público');
select throws_ok(
  $$ select public.create_menu_report('aa000000-1600-0000-0000-000000000000',
       'd1000000-1600-0000-0000-000000000000', 'other', null) $$,
  'SB409', null, 'No se puede tener dos avisos abiertos del mismo plato');
select throws_ok(
  $$ select public.create_menu_report('cc000000-1600-0000-0000-000000000000',
       'd8000000-1600-0000-0000-000000000000', 'other', null) $$,
  'P0002', null, 'No se puede avisar de un restaurante sin verificar');
select throws_ok(
  $$ select public.create_menu_report('dd000000-1600-0000-0000-000000000000', null, 'other', null) $$,
  'P0002', null, 'Ni de un restaurante sin publicar');
select throws_ok(
  $$ select public.create_menu_report('11111111-1111-1111-1111-111111111111', null, 'other', null) $$,
  'P0002', null, 'Ni de un restaurante que no existe');
select throws_ok(
  $$ select public.create_menu_report('aa000000-1600-0000-0000-000000000000',
       'd7000000-1600-0000-0000-000000000000', 'other', null) $$,
  'P0002', null, 'Ni de un plato que es de otro restaurante');
select throws_ok(
  format($$ select public.create_menu_report('aa000000-1600-0000-0000-000000000000',
       'd2000000-1600-0000-0000-000000000000', 'other', %L) $$, repeat('a', 501)),
  '23514', null, 'El texto libre tiene un máximo de 500 caracteres');
select lives_ok(
  $$ select public.create_menu_report('aa000000-1600-0000-0000-000000000000', null, 'wrong_info', null) $$,
  'Un aviso puede referirse a toda la carta (sin plato)');

-- Privacidad del comensal: solo ve sus propios avisos y no puede modificarlos.
select is((select count(*)::int from public.menu_reports), 2, 'El comensal ve solo sus avisos');
select throws_ok(
  $$ update public.menu_reports set status = 'resolved' $$,
  '42501', null, 'El comensal no puede cambiar el estado de un aviso');
select throws_ok(
  $$ insert into public.menu_reports (restaurant_id, reason)
     values ('aa000000-1600-0000-0000-000000000000', 'other') $$,
  '42501', null, 'Los avisos solo se crean con la función');

-- --- Comensal C2: límite diario -----------------------------------------------------
set local request.jwt.claims = '{"sub": "c2000000-1600-0000-0000-000000000000", "role": "authenticated"}';

select is(
  (select count(public.create_menu_report('aa000000-1600-0000-0000-000000000000', v.dish, v.reason, null))::int
     from (values
       ('d1000000-1600-0000-0000-000000000000'::uuid, 'missing_allergen'::public.report_reason),
       ('d2000000-1600-0000-0000-000000000000'::uuid, 'other'::public.report_reason),
       ('d3000000-1600-0000-0000-000000000000'::uuid, 'other'::public.report_reason),
       ('d4000000-1600-0000-0000-000000000000'::uuid, 'other'::public.report_reason),
       ('d5000000-1600-0000-0000-000000000000'::uuid, 'other'::public.report_reason)) as v (dish, reason)),
  5, 'Un usuario puede enviar 5 avisos en un día');
select throws_ok(
  $$ select public.create_menu_report('aa000000-1600-0000-0000-000000000000',
       'd6000000-1600-0000-0000-000000000000', 'other', null) $$,
  'SB429', null, 'El sexto aviso del día se rechaza con SB429');
select is((select count(*)::int from public.menu_reports), 5, 'No se guarda ningún aviso de más');

-- --- Sin sesión ---------------------------------------------------------------------
reset role;
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok(
  $$ select public.create_menu_report('aa000000-1600-0000-0000-000000000000', null, 'other', null) $$,
  '42501', null, 'Sin sesión no se puede avisar');

-- --- Dueño O: avisos anónimos --------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "0a000000-1600-0000-0000-000000000000", "role": "authenticated"}';

select is((select count(*)::int from public.menu_reports), 0,
  'El dueño no puede leer los avisos (ni su autor ni el texto)');
select columns_are(
  'public', 'restaurant_report_notices',
  array['restaurant_id', 'dish_id', 'reason', 'open_count', 'last_reported_at'],
  'Los avisos del restaurante no llevan autor ni texto libre');
select is(
  (select count(*)::int from public.restaurant_report_notices
    where reason not in ('missing_allergen', 'wrong_allergen_level')),
  0, 'Solo se avisa al restaurante de los motivos graves');
select is(
  (select open_count from public.restaurant_report_notices
    where dish_id = 'd1000000-1600-0000-0000-000000000000'),
  2, 'Los avisos graves de un mismo plato se cuentan');

-- El dueño no puede ocultar ni mostrar platos.
select throws_ok(
  $$ update public.dishes set hidden_by_admin = true where id = 'd1000000-1600-0000-0000-000000000000' $$,
  '42501', null, 'El dueño no puede ocultar sus platos con la API');

-- --- Otro dueño P --------------------------------------------------------------------
set local request.jwt.claims = '{"sub": "0b000000-1600-0000-0000-000000000000", "role": "authenticated"}';
select is((select count(*)::int from public.restaurant_report_notices), 0,
  'Otro dueño no ve los avisos ajenos');

-- --- Funciones del admin: solo admin con segundo paso --------------------------------
set local request.jwt.claims = '{"sub": "c1000000-1600-0000-0000-000000000000", "role": "authenticated"}';
select throws_ok($$ select * from public.admin_list_reports() $$, '42501', null,
  'Un comensal no puede listar los avisos');
set local request.jwt.claims = '{"sub": "0a000000-1600-0000-0000-000000000000", "role": "authenticated"}';
select throws_ok(
  $$ select public.admin_set_dish_hidden('d1000000-1600-0000-0000-000000000000', true) $$,
  '42501', null, 'Un dueño no puede ocultar platos con la función del admin');
set local request.jwt.claims = '{"sub": "ee000000-1600-0000-0000-000000000000", "role": "authenticated"}';
select throws_ok($$ select * from public.admin_list_reports() $$, '42501', null,
  'El admin sin segundo paso (aal1) tampoco puede');

set local request.jwt.claims = '{"sub": "ee000000-1600-0000-0000-000000000000", "role": "authenticated", "aal": "aal2"}';
select is(
  (select count(*)::int from public.admin_list_reports()
    where restaurant_id = 'aa000000-1600-0000-0000-000000000000'),
  7, 'El admin con segundo paso ve todos los avisos del restaurante (7)');
select is(
  (select count(*)::int from pg_proc
    where proname = 'admin_list_reports' and 'reporter_id' = any (proargnames)),
  0, 'La lista del admin no devuelve quién avisó');
select is(
  (select details from public.admin_list_reports()
    where dish_id = 'd1000000-1600-0000-0000-000000000000' and details is not null),
  'Lleva pan rallado', 'El admin sí ve el texto libre');

-- Resolver un aviso lo saca de los avisos del restaurante.
select lives_ok(
  $$ select public.admin_set_report_status(
       (select report_id from public.admin_list_reports()
         where dish_id = 'd1000000-1600-0000-0000-000000000000' and details is not null),
       'resolved') $$,
  'El admin puede marcar un aviso como resuelto');
select throws_ok(
  $$ select public.admin_set_report_status('11111111-1111-1111-1111-111111111111', 'resolved') $$,
  'P0002', null, 'Un aviso que no existe da P0002');
set local request.jwt.claims = '{"sub": "0a000000-1600-0000-0000-000000000000", "role": "authenticated"}';
select is(
  (select open_count from public.restaurant_report_notices
    where dish_id = 'd1000000-1600-0000-0000-000000000000'),
  1, 'Al resolver uno, el aviso del restaurante baja a 1');

-- --- Ocultar un plato -----------------------------------------------------------------
set local request.jwt.claims = '{"sub": "ee000000-1600-0000-0000-000000000000", "role": "authenticated", "aal": "aal2"}';
select lives_ok(
  $$ select public.admin_set_dish_hidden('d1000000-1600-0000-0000-000000000000', true) $$,
  'El admin puede ocultar un plato');
select throws_ok(
  $$ select public.admin_set_dish_hidden('11111111-1111-1111-1111-111111111111', true) $$,
  'P0002', null, 'Un plato que no existe da P0002');

-- El dueño no puede saltarse el ocultado borrando el plato y volviéndolo a crear.
set local request.jwt.claims = '{"sub": "0a000000-1600-0000-0000-000000000000", "role": "authenticated"}';
delete from public.dishes where id = 'd1000000-1600-0000-0000-000000000000';
reset role;
select is(
  (select count(*)::int from public.dishes where id = 'd1000000-1600-0000-0000-000000000000'),
  1, 'El dueño no puede borrar un plato oculto por el admin');
set local role authenticated;
set local request.jwt.claims = '{"sub": "ee000000-1600-0000-0000-000000000000", "role": "authenticated", "aal": "aal2"}';
reset role;
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is(
  (select count(*)::int from public.public_dishes where id = 'd1000000-1600-0000-0000-000000000000'),
  0, 'El plato oculto desaparece de public_dishes');
select is(
  (select count(*)::int from public.public_dish_allergens
    where dish_id = 'd1000000-1600-0000-0000-000000000000'),
  0, 'Y sus declaraciones de public_dish_allergens');
select is(
  (select count(*)::int from public.public_dishes where id = 'd2000000-1600-0000-0000-000000000000'),
  1, 'Los demás platos siguen visibles');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "c1000000-1600-0000-0000-000000000000", "role": "authenticated"}';
select throws_ok(
  $$ select public.create_menu_report('aa000000-1600-0000-0000-000000000000',
       'd1000000-1600-0000-0000-000000000000', 'other', null) $$,
  'P0002', null, 'Tampoco se puede avisar de un plato oculto');

reset role;
select is(
  (select actor_kind from public.menu_audit_log
    where dish_id = 'd1000000-1600-0000-0000-000000000000' and field = 'dish'
      and action = 'update' and new_value ? 'hidden_by_admin'),
  'admin', 'Ocultar un plato queda en el historial como cambio del admin');

-- Mostrarlo de nuevo.
set local request.jwt.claims = '{"sub": "ee000000-1600-0000-0000-000000000000", "role": "authenticated", "aal": "aal2"}';
set local role authenticated;
select lives_ok(
  $$ select public.admin_set_dish_hidden('d1000000-1600-0000-0000-000000000000', false) $$,
  'El admin puede volver a mostrarlo');
reset role;
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select is(
  (select count(*)::int from public.public_dishes where id = 'd1000000-1600-0000-0000-000000000000'),
  1, 'Y reaparece en la carta pública');

-- --- Borrar el plato: el aviso sobrevive ----------------------------------------------
reset role;
delete from public.dishes where id = 'd2000000-1600-0000-0000-000000000000';
set local role authenticated;
set local request.jwt.claims = '{"sub": "ee000000-1600-0000-0000-000000000000", "role": "authenticated", "aal": "aal2"}';
select is(
  (select count(*)::int from public.admin_list_reports()
    where dish_id is null and restaurant_id = 'aa000000-1600-0000-0000-000000000000'),
  2, 'Al borrar el plato, su aviso sigue en la lista del admin (con el plato vacío)');

select * from finish();
rollback;
