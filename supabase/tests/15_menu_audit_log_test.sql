-- Registro inalterable de cambios en la carta (menu_audit_log).
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- A dueño con dos restaurantes, B otro dueño, X admin.
insert into auth.users (id, raw_user_meta_data) values
  ('aaaaaaaa-1500-0000-0000-000000000000', '{"role": "restaurant_owner", "accepted_terms": true}'),
  ('bbbbbbbb-1500-0000-0000-000000000000', '{"role": "restaurant_owner", "accepted_terms": true}'),
  ('eeeeeeee-1500-0000-0000-000000000000', '{}');
update public.profiles set role = 'admin' where id = 'eeeeeeee-1500-0000-0000-000000000000';

insert into public.restaurants (id, owner_id, name, slug, city) values
  ('aaaaaaaa-1500-1111-0000-000000000000', 'aaaaaaaa-1500-0000-0000-000000000000', 'Casa A1', 'casa-a1-audit', 'Madrid'),
  ('aaaaaaaa-1500-2222-0000-000000000000', 'aaaaaaaa-1500-0000-0000-000000000000', 'Casa A2', 'casa-a2-audit', 'Madrid'),
  ('bbbbbbbb-1500-1111-0000-000000000000', 'bbbbbbbb-1500-0000-0000-000000000000', 'Casa B', 'casa-b-audit', 'Madrid');

-- Inserción sin sesión (rol de servicio / migraciones): actor «system».
insert into public.dishes (id, restaurant_id, name, price_cents) values
  ('bbbbbbbb-1500-3333-0000-000000000000', 'bbbbbbbb-1500-1111-0000-000000000000', 'Plato B', 300);

select is(
  (select actor_kind from public.menu_audit_log
    where dish_id = 'bbbbbbbb-1500-3333-0000-000000000000' and action = 'create'),
  'system', 'Un cambio sin sesión se registra como system');
select is(
  (select actor_id from public.menu_audit_log
    where dish_id = 'bbbbbbbb-1500-3333-0000-000000000000' and action = 'create'),
  null, 'El actor system no tiene actor_id');

-- Un admin con sesión: actor «admin».
set local request.jwt.claims = '{"sub": "eeeeeeee-1500-0000-0000-000000000000", "role": "authenticated", "aal": "aal2"}';
update public.dishes set price_cents = 350 where id = 'bbbbbbbb-1500-3333-0000-000000000000';
select is(
  (select actor_kind from public.menu_audit_log
    where dish_id = 'bbbbbbbb-1500-3333-0000-000000000000' and action = 'update'),
  'admin', 'El cambio hecho por un admin se registra como admin');
reset role;
set local request.jwt.claims = '{}';

-- --- Dueño A: platos ---------------------------------------------------------------
-- El permiso de insertar en dishes es por columna y no incluye id: el plato con id
-- fijo se crea como superusuario, pero con la sesión del dueño (el actor sale del JWT).
set local request.jwt.claims = '{"sub": "aaaaaaaa-1500-0000-0000-000000000000", "role": "authenticated"}';
insert into public.dishes (id, restaurant_id, name, price_cents) values
  ('aaaaaaaa-1500-3333-0000-000000000000', 'aaaaaaaa-1500-1111-0000-000000000000', 'Plato A', 500);
set local role authenticated;

select is(
  (select count(*)::int from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and action = 'create' and field = 'dish'),
  1, 'Crear un plato deja una fila create');
select is(
  (select new_value ->> 'name' from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and action = 'create'),
  'Plato A', 'La fila create guarda el nombre del plato');
select is(
  (select actor_kind from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and action = 'create'),
  'owner', 'El dueño queda registrado como owner');
select is(
  (select actor_id from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and action = 'create'),
  'aaaaaaaa-1500-0000-0000-000000000000'::uuid, 'Se guarda quién hizo el cambio');
select is(
  (select restaurant_name from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and action = 'create'),
  'Casa A1', 'Se copia el nombre del restaurante');

update public.dishes set name = 'Plato A2', price_cents = 600
  where id = 'aaaaaaaa-1500-3333-0000-000000000000';
select is(
  (select old_value from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and action = 'update'),
  '{"name": "Plato A", "price_cents": 500}'::jsonb, 'El update guarda solo los valores anteriores que cambian');
select is(
  (select new_value from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and action = 'update'),
  '{"name": "Plato A2", "price_cents": 600}'::jsonb, 'El update guarda solo los valores nuevos que cambian');

-- Cambios que no son reales no dejan rastro.
update public.dishes set name = 'Plato A2', price_cents = 600
  where id = 'aaaaaaaa-1500-3333-0000-000000000000';
update public.dishes set sort_order = 7 where id = 'aaaaaaaa-1500-3333-0000-000000000000';
select is(
  (select count(*)::int from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and action = 'update'),
  1, 'Guardar sin cambios, o solo reordenar, no añade filas');

-- --- Alérgenos: set_dish_allergens solo registra diferencias reales ------------------
select public.set_dish_allergens('aaaaaaaa-1500-3333-0000-000000000000',
  '[{"allergen": "gluten", "level": "contains"}, {"allergen": "milk", "level": "may_contain"}]');
select is(
  (select count(*)::int from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and field = 'allergen' and action = 'create'),
  2, 'Declarar dos alérgenos nuevos deja dos filas create');

select public.set_dish_allergens('aaaaaaaa-1500-3333-0000-000000000000',
  '[{"allergen": "gluten", "level": "contains"}, {"allergen": "milk", "level": "may_contain"}]');
select is(
  (select count(*)::int from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and field = 'allergen'),
  2, 'Guardar los mismos alérgenos otra vez no deja filas nuevas');

select public.set_dish_allergens('aaaaaaaa-1500-3333-0000-000000000000',
  '[{"allergen": "gluten", "level": "free_from"}, {"allergen": "milk", "level": "may_contain"}]');
select is(
  (select old_value from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and field = 'allergen'
      and action = 'update' and allergen = 'gluten'),
  '{"level": "contains"}'::jsonb, 'Cambiar un nivel deja un update con el nivel anterior');
select is(
  (select new_value from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and field = 'allergen'
      and action = 'update' and allergen = 'gluten'),
  '{"level": "free_from"}'::jsonb, 'Y el nivel nuevo');

select public.set_dish_allergens('aaaaaaaa-1500-3333-0000-000000000000',
  '[{"allergen": "gluten", "level": "free_from"}, {"allergen": "eggs", "level": "contains"}]');
select is(
  (select count(*)::int from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and field = 'allergen'
      and action = 'delete' and allergen = 'milk'),
  1, 'Quitar un alérgeno deja una fila delete');
select is(
  (select count(*)::int from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and field = 'allergen'
      and action = 'create' and allergen = 'eggs'),
  1, 'Añadir un alérgeno deja una fila create');

-- Los errores de set_dish_allergens se conservan y no dejan filas.
select throws_ok(
  $$ select public.set_dish_allergens('aaaaaaaa-1500-3333-0000-000000000000',
       '[{"allergen": "eggs", "level": "contains"}, {"allergen": "eggs", "level": "free_from"}]') $$,
  '23505', null, 'Un alérgeno repetido en el array sigue dando 23505');
select throws_ok(
  $$ select public.set_dish_allergens('aaaaaaaa-1500-3333-0000-000000000000',
       '[{"allergen": "eggs", "level": "nunca"}]') $$,
  '22P02', null, 'Un nivel inválido sigue dando 22P02');
select is(
  (select count(*)::int from public.dish_allergens
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000'),
  2, 'Tras los errores, las declaraciones quedan intactas');

-- Borrar el plato.
delete from public.dishes where id = 'aaaaaaaa-1500-3333-0000-000000000000';
select is(
  (select old_value ->> 'name' from public.menu_audit_log
    where dish_id = 'aaaaaaaa-1500-3333-0000-000000000000' and action = 'delete' and field = 'dish'),
  'Plato A2', 'Borrar un plato guarda cómo era');

-- --- Inmutabilidad -----------------------------------------------------------------
select throws_ok(
  $$ insert into public.menu_audit_log (restaurant_id, actor_kind, action, field)
     values ('aaaaaaaa-1500-1111-0000-000000000000', 'owner', 'create', 'dish') $$,
  '42501', null, 'El dueño no puede insertar en el historial');
select throws_ok(
  $$ update public.menu_audit_log set action = 'create' $$,
  '42501', null, 'El dueño no puede editar el historial');
select throws_ok(
  $$ delete from public.menu_audit_log $$,
  '42501', null, 'El dueño no puede borrar el historial');

-- --- Aislamiento entre dueños -------------------------------------------------------
-- A tiene dos restaurantes: cambia un plato en el segundo y lo ve junto al primero.
reset role;
insert into public.dishes (id, restaurant_id, name) values
  ('aaaaaaaa-1500-4444-0000-000000000000', 'aaaaaaaa-1500-2222-0000-000000000000', 'Plato A segundo');
set local role authenticated;
select is(
  (select count(distinct restaurant_id)::int from public.menu_audit_log),
  2, 'Un dueño con dos restaurantes ve el historial de los dos');
select is(
  (select count(*)::int from public.menu_audit_log
    where restaurant_id = 'bbbbbbbb-1500-1111-0000-000000000000'),
  0, 'Y nada del restaurante de otro dueño');

set local request.jwt.claims = '{"sub": "bbbbbbbb-1500-0000-0000-000000000000", "role": "authenticated"}';
select is(
  (select count(*)::int from public.menu_audit_log
    where restaurant_id in ('aaaaaaaa-1500-1111-0000-000000000000', 'aaaaaaaa-1500-2222-0000-000000000000')),
  0, 'Otro dueño no ve el historial ajeno');
select is(
  (select count(*)::int from public.menu_audit_log
    where restaurant_id = 'bbbbbbbb-1500-1111-0000-000000000000'),
  2, 'Cada dueño ve el suyo (alta y cambio hechos como system y admin)');

-- --- Conservación -----------------------------------------------------------------
reset role;
set local request.jwt.claims = '{}';

delete from public.restaurants where id = 'bbbbbbbb-1500-1111-0000-000000000000';
select cmp_ok(
  (select count(*)::int from public.menu_audit_log
    where restaurant_id = 'bbbbbbbb-1500-1111-0000-000000000000'),
  '>=', 2, 'El historial sobrevive al borrar el restaurante');

insert into public.menu_audit_log (restaurant_id, action, field, actor_kind, created_at) values
  ('aaaaaaaa-1500-9999-0000-000000000000', 'create', 'dish', 'system', now() - interval '4 years'),
  ('aaaaaaaa-1500-8888-0000-000000000000', 'create', 'dish', 'system', now() - interval '2 years');
select private.purge_menu_audit_log();
select is(
  (select count(*)::int from public.menu_audit_log
    where restaurant_id = 'aaaaaaaa-1500-9999-0000-000000000000'),
  0, 'La limpieza borra lo de hace más de 3 años');
select is(
  (select count(*)::int from public.menu_audit_log
    where restaurant_id = 'aaaaaaaa-1500-8888-0000-000000000000'),
  1, 'Y conserva lo de hace 2 años');

select * from finish();
rollback;
