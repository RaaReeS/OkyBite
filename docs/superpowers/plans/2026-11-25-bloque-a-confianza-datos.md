# Bloque A: confianza y datos. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Exportar los datos del usuario, registrar cada cambio de la carta y permitir reportar errores de una carta (admin + aviso anónimo al restaurante).

**Architecture:** Toda la seguridad vive en la base de datos (migraciones con RLS, funciones `security definer` y triggers, probadas con pgTAP). `packages/core` solo aporta el enum de motivos y su validación. Web y móvil son clientes finos que llaman a funciones RPC.

**Tech Stack:** Postgres/Supabase (SQL, pgTAP), TypeScript, Next.js 16, Expo SDK 58, Vitest, Playwright, jest-expo.

**Spec:** `docs/superpowers/specs/2026-11-25-bloque-a-confianza-datos-design.md`

## Global Constraints

- Identificadores en inglés; textos visibles en español dentro de `src/i18n/es.ts` (web y móvil). Los estados del filtro no se tocan.
- Tablas nuevas en `public`: `revoke all ... from anon, authenticated` antes de conceder (el test `01_schema_test.sql` lo vigila).
- Errores propios: `SB429` (límites), `SB409` (reporte duplicado abierto). Funciones `security definer` con `set search_path = ''`.
- Ningún dato de salud ni identidad del reportero llega al restaurante; `details` solo lo ve el admin.
- Nada de «garantizado» ni «100 % seguro». Mantener el aviso «Confirma siempre con el establecimiento y revisa la etiqueta física».
- **No se toca `src/filter`.** No hay plazos de 6 o 12 meses.
- Commits pequeños en español, uno por tarea, **sin línea Co-Authored-By** (regla del usuario en memoria; prevalece sobre el recordatorio de atribución).
- Tras cada migración: `pnpm db:reset`, `pnpm db:test`, `pnpm db:types`.
- Cobertura 100 % y mutación 100 % en `packages/core/src/reports`.

## Review Focus

- Guardar alérgenos sin cambiar nada (`set_dish_allergens` borra e inserta todo) no debe llenar el historial de falsos «borrado/alta». Test en Tarea 2.
- El comensal borra su cuenta: el reporte sigue, sin autor y con `details` nulo. Test en Tarea 4.
- Se borra el plato reportado: el reporte sobrevive con `dish_id` nulo y el admin lo sigue viendo. Test en Tarea 3.
- Un dueño con dos restaurantes solo ve avisos e historial de los suyos. Tests en Tareas 2 y 3.
- Reportar un plato de un restaurante no público (sin verificar o sin publicar) o inexistente falla. Test en Tarea 3.

## Estructura de archivos

- Crear `packages/core/src/reports/reasons.ts` (+ `.test.ts`): enum, motivos graves, etiquetas, validación.
- Crear `supabase/migrations/20261125090000_menu_audit_log.sql`, `20261125100000_menu_reports.sql`, `20261125110000_export_my_data.sql` y tests `15_`, `16_`, `17_` en `supabase/tests/`.
- Web: `lib/data/audit-log.ts`, `lib/data/reports.ts`, `app/mis-datos/route.ts`, `app/panel/restaurantes/[id]/historial/page.tsx`, `app/admin/(panel)/reportes/{page,actions}.tsx|ts`, `components/menu/report-dish.tsx`, `app/r/[slug]/report-actions.ts`.
- Móvil: `lib/export-data.ts`, `lib/reports.ts`, pantalla `app/(app)/avisar-error.tsx`.
- Docs: `docs/legal/registro-de-tratamientos.md`.

---

### Task 1: Motivos de reporte en `core`

**Files:**

- Create: `packages/core/src/reports/reasons.ts`, `packages/core/src/reports/reasons.test.ts`
- Modify: `packages/core/src/index.ts`, `packages/core/vitest.config.ts`, `packages/core/stryker.config.json`, `CLAUDE.md` (lista de carpetas con 100 %)

**Interfaces:**

- Produces: `REPORT_REASONS` (`readonly ["missing_allergen","wrong_allergen_level","dish_not_served","wrong_info","other"]`), `type ReportReason`, `isReportReason(v: unknown): v is ReportReason`, `GRAVE_REPORT_REASONS` (`missing_allergen`, `wrong_allergen_level`), `isGraveReportReason(r: ReportReason): boolean`, `REPORT_REASON_LABELS: Record<ReportReason, string>`, `REPORT_DETAILS_MAX = 500`, `validateReportDetails(raw: string | null | undefined): { ok: true; value: string | null } | { ok: false }` (recorta; vacío → `null`; > 500 → `ok: false`).

- [ ] **Step 1: Tests** en `reasons.test.ts`: `isReportReason("other")` true y `"gluten"`/`42`/`null` false; `isGraveReportReason` true solo para los dos graves; todas las claves de `REPORT_REASON_LABELS` existen y ninguna etiqueta contiene «garantiz» ni «100 %»; `validateReportDetails("  hola ")` → `{ok:true,value:"hola"}`; `"   "`, `""`, `null`, `undefined` → `{ok:true,value:null}`; 500 caracteres ok, 501 `{ok:false}`; un texto de 500 caracteres con espacios alrededor se recorta antes de contar.
- [ ] **Step 2:** `pnpm --filter @okybite/core test` → falla (módulo inexistente).
- [ ] **Step 3:** Implementar `reasons.ts` con las firmas de Interfaces; exportar desde `index.ts`.
- [ ] **Step 4:** Añadir `"src/reports/**"` a `coverage.thresholds` (100 %) y a `mutate` de Stryker; actualizar la lista de `pnpm test` / `pnpm test:mutation` en `CLAUDE.md`.
- [ ] **Step 5:** `pnpm --filter @okybite/core test` y `pnpm test:mutation` → pasan, cobertura y mutación 100 %.
- [ ] **Step 6:** Commit `feat(core): motivos de reporte y validación del texto`.

---

### Task 2: Auditoría de cambios en la carta (base de datos)

**Files:**

- Create: `supabase/migrations/20261125090000_menu_audit_log.sql`, `supabase/tests/15_menu_audit_log_test.sql`
- Modify: `packages/core/src/db/database.types.ts` (con `pnpm db:types`)

**Interfaces:**

- Produces: tabla `public.menu_audit_log(id uuid pk, restaurant_id uuid, restaurant_name text, dish_id uuid, dish_name text, actor_id uuid, actor_kind text check in ('owner','admin','system'), action text check in ('create','update','delete'), field text check in ('dish','allergen'), allergen public.allergen null, old_value jsonb, new_value jsonb, created_at timestamptz default now())`. Sin claves foráneas. Índice `(restaurant_id, created_at desc)`. `private.purge_menu_audit_log() returns void` (borra filas de más de 3 años).
- `set_dish_allergens(target_dish_id uuid, declarations jsonb)` conserva firma, errores (`22023`, `22P02`, `23502`, `23505`, `42501`) y atomicidad, pero **solo toca las filas que cambian**.

- [ ] **Step 1: Test pgTAP** (`15_…`): un dueño edita nombre y precio de un plato → 1 fila `update/dish` con `old_value`/`new_value` solo de los campos cambiados, `actor_kind='owner'`; actualizar sin cambiar nada → 0 filas nuevas; crear y borrar plato → `create` y `delete`; `set_dish_allergens` con el mismo array dos veces → 0 filas la segunda vez; cambiar un nivel → 1 fila `update/allergen`; quitar un alérgeno → `delete`; añadir uno → `create`; el dueño no puede `insert`, `update` ni `delete` en la tabla (`throws_ok 42501`); otro dueño ve 0 filas del restaurante ajeno y un dueño con dos restaurantes solo ve los suyos; borrar el restaurante conserva las filas; `purge_menu_audit_log()` borra una fila de hace 4 años y respeta una de hace 2.
- [ ] **Step 2:** `pnpm db:reset && pnpm db:test` → falla (tabla inexistente).
- [ ] **Step 3: Migración.** Tabla con `enable row level security`, `revoke all` a `anon, authenticated`, `grant select` a `authenticated` y política de lectura `using ((select private.owns_restaurant(restaurant_id)))`. Triggers `after insert or update or delete` en `dishes` y en `dish_allergens` (funciones `private.audit_dish_change()` y `private.audit_dish_allergen_change()`, `security definer`): en update, `when (old.* is distinct from new.*)` y comparar solo `name, description, price_cents, category, ingredients, is_active`; `actor_kind` = `admin` si el rol de `auth.uid()` es admin, `owner` si hay sesión, `system` si no; copiar nombre de restaurante y plato. Reescribir `set_dish_allergens` (mismo archivo de migración, `create or replace`): rechazar duplicados con `23505` antes de tocar nada, borrar los alérgenos ausentes y insertar o actualizar solo los distintos. Planificar `purge_menu_audit_log` con `pg_cron` solo si la extensión existe (`do $$ … $$` condicional).
- [ ] **Step 4:** `pnpm db:reset && pnpm db:test` → todo en verde, incluidos `05_` (set_dish_allergens) y `01_` (esquema). `pnpm db:types`.
- [ ] **Step 5:** Commit `feat(db): registro inalterable de cambios en la carta`.

---

### Task 3: Reportes de errores (base de datos)

**Files:**

- Create: `supabase/migrations/20261125100000_menu_reports.sql`, `supabase/tests/16_menu_reports_test.sql`
- Modify: `packages/core/src/db/database.types.ts`

**Interfaces:**

- Produces: enums `report_reason` (los 5 valores de `REPORT_REASONS`) y `report_status` (`open`,`resolved`,`dismissed`); tabla `public.menu_reports(id, reporter_id uuid references profiles on delete set null, restaurant_id uuid references restaurants on delete cascade, dish_id uuid references dishes on delete set null, reason, details text check (char_length <= 500), status default 'open', created_at, handled_at)`; columna `dishes.hidden_by_admin boolean not null default false`; funciones `public.create_menu_report(p_restaurant_id uuid, p_dish_id uuid, p_reason public.report_reason, p_details text) returns uuid`, `public.admin_list_reports() returns table(report_id uuid, restaurant_id uuid, restaurant_name text, city text, dish_id uuid, dish_name text, reason public.report_reason, details text, status public.report_status, created_at timestamptz, dish_hidden boolean)` (sin `reporter_id`), `public.admin_set_report_status(p_report_id uuid, p_status public.report_status) returns void`, `public.admin_set_dish_hidden(p_dish_id uuid, p_hidden boolean) returns void`; vista `public.restaurant_report_notices(restaurant_id, dish_id, reason, open_count, last_reported_at)`.
- Consumes: `private.require_admin()`, `private.owns_restaurant(uuid)`.

- [ ] **Step 1: Test pgTAP** (`16_…`): comensal crea un reporte de un restaurante público → fila `open`; restaurante no verificado, no publicado o id inexistente → `P0002`; plato de otro restaurante → `P0002`; segundo reporte abierto del mismo usuario y plato → `SB409`; el sexto del día → `SB429` (el límite es por usuario); `details` > 500 → error; el comensal solo ve sus reportes y no puede actualizarlos; el dueño **no puede** `select` de `menu_reports` ni ver `reporter_id`/`details` por ninguna vía; `restaurant_report_notices` del dueño solo devuelve motivos graves, solo de sus platos y sin columnas de autor ni texto (comprobar la lista de columnas con `columns_are`); un dueño con dos restaurantes no ve los avisos del otro; borrar el plato deja el reporte con `dish_id` nulo y `admin_list_reports()` lo sigue devolviendo; `admin_*` fallan para no admin (`42501`) y funcionan para admin con `aal2`, igual que `10_restaurant_verification_test.sql`; `admin_set_dish_hidden(…, true)` quita el plato de `public_dishes` y `public_dish_allergens`; el dueño no puede actualizar `hidden_by_admin` (permiso de columna); cambiar el plato oculto lo deja registrado en `menu_audit_log` con `actor_kind` correcto.
- [ ] **Step 2:** `pnpm db:reset && pnpm db:test` → falla.
- [ ] **Step 3: Migración.** Seguir `20261113090000_restaurant_request_limit.sql` para el límite (trigger o comprobación dentro de la función con ventana de 24 h y 5 reportes) y `20261113100000_restaurant_verification.sql` para las funciones admin y el `create or replace view` de `public_dishes` y `public_dish_allergens`, que añaden `and not d.hidden_by_admin`. La tabla lleva RLS, `revoke all` y `grant select` solo para su autor (`reporter_id = auth.uid()`); el insert solo ocurre vía `create_menu_report`. Índice único parcial sobre `(reporter_id, dish_id) where status = 'open'`. `restaurant_report_notices` con `security_invoker = false, security_barrier = true`, filtrada por `private.owns_restaurant(restaurant_id)` y por motivos graves abiertos.
- [ ] **Step 4:** `pnpm db:reset && pnpm db:test` → verde. `pnpm db:types`. Añadir al test de `core` que compara enums con los tipos generados (seguir cómo se hace con `allergen`) la igualdad entre `report_reason` y `REPORT_REASONS`.
- [ ] **Step 5:** Commit `feat(db): reportes de errores en la carta y plato oculto por el admin`.

---

### Task 4: Exportar mis datos y borrado de cuenta (base de datos)

**Files:**

- Create: `supabase/migrations/20261125110000_export_my_data.sql`, `supabase/tests/17_export_my_data_test.sql`
- Modify: `packages/core/src/db/database.types.ts`

**Interfaces:**

- Produces: `public.export_my_data() returns jsonb` con claves `exported_at, account{email,role,display_name,plan,terms_accepted_at,created_at}, allergens[], family_members[{name,created_at,allergens[]}], restaurant_requests[], reports[{restaurant,dish,reason,details,status,created_at}], restaurants[{…,dishes[{…,declarations[]}]}]` (la última solo para dueños); tabla `private.data_exports(user_id, created_at)`.
- Modifica `public.delete_own_account()`: antes de borrar, pone `details = null` en los reportes del usuario y `actor_id = null` en `menu_audit_log`.

- [ ] **Step 1: Test pgTAP** (`17_…`): un usuario recibe su email y sus alergias; no aparece nada de otro usuario; los familiares salen solo para su titular; un dueño recibe sus restaurantes y platos y un comensal no tiene la clave `restaurants` con datos; sin sesión → `42501`; la cuarta exportación en 24 h → `SB429`; tras `delete_own_account()` el reporte existe con `reporter_id` nulo y `details` nulo, y `menu_audit_log.actor_id` es nulo.
- [ ] **Step 2:** `pnpm db:reset && pnpm db:test` → falla.
- [ ] **Step 3: Migración.** Función `security definer` sin parámetros, `revoke all … from public, anon, authenticated` y `grant execute … to authenticated`; registra la llamada en `private.data_exports` y aplica el límite de 3 en 24 h. Reemplazar `delete_own_account` conservando su firma y permisos.
- [ ] **Step 4:** `pnpm db:reset && pnpm db:test` → todo verde (incluido `06_delete_own_account_test.sql`). `pnpm db:types`.
- [ ] **Step 5:** Commit `feat(db): exportar mis datos y limpiar reportes y auditoría al borrar la cuenta`.

---

### Task 5: Exportar mis datos en la web

**Files:**

- Create: `apps/web/src/app/mis-datos/route.ts`, `apps/web/e2e/data-export.spec.ts`
- Modify: `apps/web/src/app/comensal/cuenta/page.tsx`, `apps/web/src/app/panel/page.tsx`, `apps/web/src/i18n/es.ts`, `apps/web/src/proxy.ts` (si hay lista de rutas)

**Interfaces:**

- Consumes: `supabase.rpc("export_my_data")`.
- Produces: `GET /mis-datos` → JSON con `Content-Disposition: attachment; filename="okybite-datos-AAAA-MM-DD.json"` y `Cache-Control: no-store`; 401 sin sesión; 429 con `SB429`.

- [ ] **Step 1: Test e2e** (`data-export.spec.ts`): el comensal de prueba abre Cuenta, pulsa «Descargar mis datos» y el archivo contiene su email y no el del restaurante; sin sesión `/mis-datos` redirige o responde 401; el dueño de prueba ve el botón en `/panel` y su archivo incluye `restaurants`.
- [ ] **Step 2:** `pnpm test:e2e -- data-export` → falla.
- [ ] **Step 3:** Implementar el Route Handler (comprobar sesión en el propio handler, regla de `CLAUDE.md`), el enlace de descarga (enlace normal, no `<Link>`) en las dos páginas y los textos en `es.ts`, con una frase de aviso: «Este archivo contiene tus datos de salud. Guárdalo en un lugar seguro».
- [ ] **Step 4:** `pnpm test:e2e -- data-export`, `pnpm lint`, `pnpm typecheck` → pasan.
- [ ] **Step 5:** Commit `feat(web): descargar mis datos`.

---

### Task 6: Exportar mis datos en la app

**Files:**

- Create: `apps/mobile/src/lib/export-data.ts`, `apps/mobile/src/lib/export-data.test.ts`
- Modify: `apps/mobile/src/app/(app)/cuenta.tsx`, `apps/mobile/src/i18n/es.ts`

**Interfaces:**

- Produces: `exportMyData(client): Promise<{ ok: true; json: string; fileName: string } | { ok: false; reason: "rate_limited" | "failed" }>`.

- [ ] **Step 1: Test jest** (`export-data.test.ts`): éxito devuelve JSON con sangría de 2 espacios y `fileName` `okybite-datos-AAAA-MM-DD.json`; error con código `SB429` → `rate_limited`; cualquier otro error → `failed`.
- [ ] **Step 2:** `pnpm --filter @okybite/mobile test -- export-data` → falla.
- [ ] **Step 3:** Implementar `exportMyData` y un botón «Descargar mis datos» en `cuenta.tsx` que comparte el JSON con `Share.share` de React Native (sin dependencias nuevas). Mensajes de límite y de error en `es.ts`.
- [ ] **Step 4:** Test de pantalla en `__tests__/` (pulsar el botón llama a la función y muestra el aviso de límite). `pnpm --filter @okybite/mobile test`, `pnpm lint`, `pnpm typecheck`.
- [ ] **Step 5:** Commit `feat(mobile): descargar mis datos`.

---

### Task 7: Historial de cambios en el panel

**Files:**

- Create: `apps/web/src/lib/data/audit-log.ts`, `apps/web/src/app/panel/restaurantes/[id]/historial/page.tsx`, `apps/web/e2e/menu-audit.spec.ts`
- Modify: `apps/web/src/app/panel/restaurantes/[id]/page.tsx` (botón «Historial de cambios»), `apps/web/src/i18n/es.ts`

**Interfaces:**

- Produces: `listMenuAudit(restaurantId: string, opts: { page: number; dishId?: string }): Promise<{ rows: MenuAuditRow[]; hasMore: boolean }>` (páginas de 25, más reciente primero; `requireRestaurantOwner` y comprobación de propiedad).

- [ ] **Step 1: Test e2e:** el dueño edita el precio de un plato y en `/historial` aparece la fila con «precio», valor anterior y nuevo; guardar los alérgenos sin cambiarlos no añade filas; otro dueño recibe 404 en el historial ajeno; el historial no ofrece ningún botón de editar ni borrar.
- [ ] **Step 2:** `pnpm test:e2e -- menu-audit` → falla.
- [ ] **Step 3:** Implementar la página (solo lectura, paginada, filtro por plato con parámetro de URL validado como id) y el acceso desde la ficha del restaurante. Texto: «Registro de cambios de tu carta».
- [ ] **Step 4:** `pnpm test:e2e -- menu-audit`, `pnpm lint`, `pnpm typecheck` → pasan.
- [ ] **Step 5:** Commit `feat(web): historial de cambios de la carta`.

---

### Task 8: Avisar de un error en la web (comensal)

**Files:**

- Create: `apps/web/src/lib/data/reports.ts`, `apps/web/src/components/menu/report-dish.tsx`, `apps/web/src/app/r/[slug]/report-actions.ts`, `apps/web/e2e/reports.spec.ts`
- Modify: `apps/web/src/components/menu/menu-view.tsx`, `apps/web/src/app/r/[slug]/page.tsx`, `apps/web/src/app/comensal/restaurantes/…` (donde se muestre la carta), `apps/web/src/i18n/es.ts`

**Interfaces:**

- Consumes: `REPORT_REASONS`, `isReportReason`, `validateReportDetails`, `REPORT_REASON_LABELS` (Tarea 1); RPC `create_menu_report`.
- Produces: Server Action `reportDish(_prev: FormState, formData: FormData): Promise<FormState>` que valida `restaurantId`, `dishId` (ids), `reason` y `details`, exige sesión de comensal y traduce `SB429`, `SB409` y `P0002` a mensajes propios.

- [ ] **Step 1: Test e2e** (`reports.spec.ts`): sin sesión el botón invita a iniciar sesión; el comensal manda un aviso con motivo y ve la confirmación; reenviar sobre el mismo plato muestra «Ya avisaste de este plato»; el formulario contiene el aviso «No incluyas datos de salud»; el motivo es obligatorio.
- [ ] **Step 2:** `pnpm test:e2e -- reports` → falla.
- [ ] **Step 3:** Implementar la acción (`"use server"`, solo exporta la acción, ids validados) y un botón «Avisar de un error» por plato dentro de `MenuView`, recibido como prop opcional para no cargar la carta de impresión ni la vista previa del dueño.
- [ ] **Step 4:** `pnpm test:e2e -- reports`, `pnpm lint`, `pnpm typecheck` → pasan.
- [ ] **Step 5:** Commit `feat(web): avisar de un error en un plato`.

---

### Task 9: Gestión de reportes por el admin

**Files:**

- Create: `apps/web/src/app/admin/(panel)/reportes/page.tsx`, `apps/web/src/app/admin/(panel)/reportes/actions.ts`, `apps/web/e2e/admin-reports.spec.ts`
- Modify: `apps/web/src/lib/data/reports.ts` (`listReports()`), `apps/web/src/app/admin/(panel)/layout.tsx` (enlace en la navegación), `apps/web/src/i18n/es.ts`

**Interfaces:**

- Consumes: RPC `admin_list_reports`, `admin_set_report_status`, `admin_set_dish_hidden`.
- Produces: Server Actions `setReportStatus(formData)` y `setDishHidden(formData)`, ambas con `requireAdmin()` y validación de ids.

- [ ] **Step 1: Test e2e** (en el proyecto de admin, un solo worker, como `admin-plans.spec.ts`): el admin ve el reporte agrupado por plato con el texto libre; ninguna pantalla muestra quién lo envió; marcar «resuelto» lo saca de pendientes; ocultar un plato lo hace desaparecer de `/r/[slug]` y reactivarlo lo devuelve.
- [ ] **Step 2:** `pnpm test:e2e -- admin-reports` → falla.
- [ ] **Step 3:** Implementar página y acciones siguiendo `solicitudes/` (filtros `pendientes`/`resueltos`) y la navegación.
- [ ] **Step 4:** `pnpm test:e2e -- admin-reports`, `pnpm lint`, `pnpm typecheck` → pasan.
- [ ] **Step 5:** Commit `feat(web): panel del admin para los reportes de errores`.

---

### Task 10: Avisos al restaurante y plato oculto en el panel

**Files:**

- Create: `apps/web/e2e/report-notices.spec.ts`
- Modify: `apps/web/src/lib/data/dishes.ts` (leer `hidden_by_admin`), `apps/web/src/lib/data/reports.ts` (`listReportNotices(restaurantId)`), `apps/web/src/app/panel/restaurantes/[id]/platos/page.tsx`, `apps/web/src/i18n/es.ts`

**Interfaces:**

- Consumes: vista `restaurant_report_notices`, columna `dishes.hidden_by_admin`.

- [ ] **Step 1: Test e2e:** tras un reporte grave, el dueño ve «1 persona ha avisado de un posible error en este plato» con el motivo y sin ningún dato del autor; un reporte de motivo leve no genera aviso; con el plato oculto ve «Plato oculto por una incidencia reportada» y no hay botón para mostrarlo; otro dueño no ve nada.
- [ ] **Step 2:** `pnpm test:e2e -- report-notices` → falla.
- [ ] **Step 3:** Mostrar el aviso y la etiqueta en la lista de platos. Texto: «Revisa su declaración y confirma con tu cocina».
- [ ] **Step 4:** `pnpm test:e2e -- report-notices` y `pnpm test:e2e` completo (los tests antiguos del panel deben seguir pasando).
- [ ] **Step 5:** Commit `feat(web): avisos de reportes y plato oculto en el panel del restaurante`.

---

### Task 11: Avisar de un error en la app

**Files:**

- Create: `apps/mobile/src/lib/reports.ts`, `apps/mobile/src/lib/reports.test.ts`, `apps/mobile/src/app/(app)/avisar-error.tsx`, `apps/mobile/src/__tests__/avisar-error.test.tsx`
- Modify: `apps/mobile/src/app/(app)/restaurante/[slug].tsx` (botón por plato), `apps/mobile/src/i18n/es.ts`

**Interfaces:**

- Produces: `createMenuReport(client, input: { restaurantId: string; dishId: string | null; reason: ReportReason; details: string | null }): Promise<{ ok: true } | { ok: false; reason: "rate_limited" | "duplicate" | "not_found" | "failed" }>` (`SB429`, `SB409`, `P0002`).

- [ ] **Step 1: Test jest:** `createMenuReport` traduce cada código a su razón; la pantalla exige motivo, muestra «No incluyas datos de salud», recorta el texto con `validateReportDetails` y muestra la confirmación; las zonas táctiles miden al menos 44 pt.
- [ ] **Step 2:** `pnpm --filter @okybite/mobile test -- reports avisar-error` → falla.
- [ ] **Step 3:** Implementar la lógica y la pantalla con `Screen`, `Button`, `Notice` y los estilos de `theme.tsx`; ruta en el `Stack` de `(app)`.
- [ ] **Step 4:** `pnpm --filter @okybite/mobile test`, `pnpm lint`, `pnpm typecheck` → pasan.
- [ ] **Step 5:** Commit `feat(mobile): avisar de un error en un plato`.

---

### Task 12: Documentación legal y de proyecto

**Files:**

- Create: `docs/legal/registro-de-tratamientos.md`
- Modify: `apps/web/src/app/privacidad/page.tsx`, `apps/web/src/app/terminos/page.tsx` (solo si menciona derechos), `CLAUDE.md`

- [ ] **Step 1:** Escribir el registro de tratamientos con la cabecera «Borrador pendiente de revisión legal» y una fila por tratamiento listado en el diseño (cuentas, perfil de alergias, familia, cartas, solicitudes, reportes, auditoría, importación con Groq, mapa, emails): finalidad, base legal propuesta, datos, encargados, transferencias, plazo (auditoría 3 años, provisional) y medidas.
- [ ] **Step 2:** En `/privacidad` añadir cómo exportar datos, que los reportes pueden contener texto libre solo visible por el administrador y que existe el historial de cambios de cartas. Actualizar el test e2e de privacidad si compara textos.
- [ ] **Step 3:** En `CLAUDE.md` documentar: exportación (`export_my_data`, `SB429` a 3/día), auditoría (`menu_audit_log`, triggers, 3 años), reportes (`create_menu_report`, `SB409`/`SB429`, `restaurant_report_notices`, `hidden_by_admin`) y el enlace al registro de tratamientos. Añadir `src/reports` a las carpetas con cobertura y mutación si no se hizo ya.
- [ ] **Step 4:** `pnpm lint` y `pnpm format:check`.
- [ ] **Step 5:** Commit `docs: registro de tratamientos y convenciones del bloque A`.

---

### Task 13: Verificación final

- [ ] **Step 1:** `pnpm db:reset && pnpm db:test` → todos los tests pgTAP en verde.
- [ ] **Step 2:** `pnpm test` (cobertura 100 % en las carpetas críticas), `pnpm test:mutation` (100 %), `pnpm lint`, `pnpm typecheck`, `pnpm format:check`.
- [ ] **Step 3:** `pnpm test:e2e` completo con Docker abierto y `pnpm db:start`.
- [ ] **Step 4:** Revisar a mano en local: un reporte de punta a punta (comensal → admin → aviso al dueño → ocultar), exportación en web y en Expo Go.
- [ ] **Step 5:** `npx supabase db push --remote --dry-run` y **parar**: aplicar a producción solo tras confirmarlo con el usuario.

## Notas para quien implemente

- El admin no lee `menu_audit_log` desde la web: el diseño decía «el admin lee todo», pero no hay pantalla para ello. Se consulta con el rol de servicio. No añadir UI sin pedirlo.
- Las tareas 1 a 4 son secuenciales (las migraciones dependen unas de otras). Las 5 a 11 pueden ir en paralelo por pares web/móvil una vez hechas las migraciones.
