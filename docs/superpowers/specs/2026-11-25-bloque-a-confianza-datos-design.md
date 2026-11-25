# Bloque A: confianza y datos (exportar datos, auditoría de la carta, reportar errores)

Fecha: 2026-11-25 · Estado: pendiente de aprobación

## Intención

Antes del piloto con restaurantes reales, SafeBite tiene que poder demostrar tres cosas: que el
usuario controla sus datos de salud (RGPD), que cada cambio en una carta deja rastro, y que un
comensal puede avisar cuando una carta declara algo que no es cierto. Este bloque cubre los puntos
**2, 5 y 8** de la lista de mejoras. Quedan fuera por decisión del usuario el aviso de carta
desactualizada (6) y el recordatorio de reconfirmar la carta (7): **no habrá plazos de 6 o 12 meses
ni cambios en el filtro de `core`.**

## Decisiones del usuario

- Reportar un error en una carta llega **a los dos**: al admin y, si el motivo es grave, también al
  restaurante (de forma anónima).
- No se toca el filtro ni se añade caducidad a las cartas.

## Objetivos

1. **Exportar mis datos** (RGPD art. 20) desde Cuenta, en web y en la app.
2. **Registro de tratamientos** (RGPD art. 30) como borrador en el repositorio, para que lo valide
   un abogado.
3. **Auditoría de cambios en la carta**: quién, cuándo, qué plato y valor anterior y nuevo,
   inalterable, visible para el dueño del restaurante.
4. **Reportar un error en una carta**: el comensal lo avisa, el admin lo gestiona, el restaurante se
   entera de los graves sin saber quién avisó, y el admin puede ocultar un plato mientras se arregla.

## Fuera de alcance

- Reescribir `/privacidad` y `/terminos` (solo se añade lo nuevo: exportación, reportes e historial).
- Asesoría jurídica real, DPA firmados y base legal definitiva.
- Reportes de usuarios sin cuenta (el QR anónimo no puede reportar: sin cuenta no hay límite de abuso).
- Notificar por email al restaurante (se ve en su panel).
- Revertir cambios desde el historial (es solo de lectura).
- Aviso de carta desactualizada, reconfirmación periódica y degradación a `sin_datos`.

## Lo que no puede pasar (reglas críticas)

- **Ningún dato de salud llega al restaurante.** El aviso al restaurante no lleva identidad, perfil de
  alergias ni texto libre del comensal.
- **El texto libre del reporte solo lo ve el admin**, porque puede contener datos de salud. Si el
  usuario borra su cuenta, el texto libre se borra y el reporte se conserva sin autor.
- **El historial de la carta no se puede editar ni borrar** desde la API, ni siquiera por el dueño.
- **El usuario solo exporta sus propios datos.** Los datos de familiares salen solo para el titular.
- **Lenguaje responsable:** ningún texto nuevo dice «garantizado» ni «100 % seguro»; el aviso
  «Confirma siempre con el establecimiento y revisa la etiqueta física» sigue presente.
- Todas las tablas nuevas llevan RLS y `revoke all` previo (el test pgTAP de esquema lo vigila).

## Approaches

**Auditoría.** (a) Triggers en la base de datos, (b) registrar desde cada Server Action, (c) tabla
de versiones del plato. **Elegida: (a).** Cubre todos los caminos (panel, importación de cartas, admin,
futuras apps) sin depender de que cada acción se acuerde de registrar. (b) se olvida de caminos y (c)
duplica los datos sin aportar más.

**Reportes.** (a) Solo al admin, (b) solo al restaurante, (c) a los dos. **Elegida por el usuario:
(c)**: admin y restaurante, con el motivo del aviso al restaurante limitado a los graves.

**Exportación.** (a) Una función SQL `export_my_data()`, (b) ensamblar el JSON en cada cliente.
**Elegida: (a).** Una sola fuente de verdad para web y móvil, y RLS/seguridad vive en la base.

## Diseño

### 1. Exportar mis datos

- `public.export_my_data()` devuelve `jsonb`, `security definer`, sin parámetros (solo exporta a
  `auth.uid()`), ejecutable solo por `authenticated`. Contenido: email, perfil (rol, nombre, plan,
  fecha de aceptación de términos, fecha de alta), alergias propias, familiares con sus alergias,
  solicitudes «Pide este restaurante», reportes enviados (con su texto libre) y, si es dueño, sus
  restaurantes con platos y declaraciones. No incluye historial de auditoría ni datos de otros.
- Web: botón «Descargar mis datos» en `/comensal/cuenta` y en el panel (Route Handler que comprueba
  sesión y devuelve `safebite-datos-AAAA-MM-DD.json` con `Content-Disposition`).
- Móvil: botón en Cuenta que pide el JSON y lo comparte con la hoja nativa de compartir.
- Límite: 3 exportaciones por usuario y día (`SB429`) para que no sea una vía de carga.
- Tests: pgTAP (un usuario no ve datos de otro, familiares solo del titular, dueño incluye su
  carta, sin sesión falla), Playwright (descarga y contenido) y jest en móvil.

### 2. Registro de tratamientos

`docs/legal/registro-de-tratamientos.md`, marcado como **borrador pendiente de revisión legal**. Una
fila por tratamiento: cuentas y autenticación, perfil de alergias (art. 9), perfiles de familia
(datos de terceros, art. 9), cartas de restaurantes, solicitudes de restaurantes, reportes de errores,
auditoría de cartas, importación de cartas con IA (Groq), mapa (OpenFreeMap, ubicación solo en el
dispositivo) y emails (Brevo). Para cada uno: finalidad, base legal propuesta, categorías de datos,
destinatarios y encargados, transferencias internacionales (Groq, EE. UU.), plazo de conservación y
medidas de seguridad. Se enlaza desde `CLAUDE.md`.

### 3. Auditoría de cambios en la carta

- Tabla `public.menu_audit_log`: `id`, `restaurant_id` (uuid **sin** clave foránea, para que sobreviva
  al borrado del restaurante), `restaurant_name` (copia), `dish_id`, `dish_name` (copia), `actor_id`
  (uuid sin clave foránea, nulo si es el sistema o el actor borró su cuenta), `actor_kind`
  (`owner`, `admin`, `system`), `action` (`create`, `update`, `delete`), `field` (`dish`,
  `allergen`), `allergen` (nulo si no aplica), `old_value jsonb`, `new_value jsonb`, `created_at`.
- Triggers `after insert/update/delete` en `dishes` (nombre, precio, descripción, ingredientes,
  categoría, `is_active`) y en `dish_allergens` (alérgeno y nivel). Solo se registran cambios reales.
  Las propuestas de la IA (`allergen_suggestions`) no se registran: aún no cuentan.
- RLS: el dueño **solo lee** el historial de sus restaurantes; sin permisos de `insert`, `update` ni
  `delete` para `authenticated` (solo los triggers, `security definer`). El admin lee todo.
- Web: pestaña «Historial de cambios» en `/panel/restaurantes/[id]`, paginada, más reciente primero,
  con filtro por plato. Texto: «Registro de cambios de tu carta», sin lenguaje de garantía.
- Conservación: **3 años** (decisión provisional mía, a confirmar con el abogado). Una tarea
  `pg_cron` borra filas más antiguas. `delete_own_account()` pone a nulo `actor_id` de las filas del
  usuario.
- Tests: pgTAP (el dueño no puede insertar, editar ni borrar; otro dueño no ve el historial; el
  trigger registra create/update/delete; el historial sobrevive al borrar el restaurante; solo cambios
  reales) y Playwright (editar un plato y verlo en el historial).

### 4. Reportar un error en una carta

- Enum en `packages/core` (`src/reports`, nueva carpeta con 100 % de cobertura y mutación, añadida a
  los scripts y a `CLAUDE.md`): `REPORT_REASONS`:
  - Graves (avisan al restaurante): `missing_allergen` («contiene un alérgeno que no figura») y
    `wrong_allergen_level` («figura sin trazas o sin alérgeno y sí tiene»).
  - Resto (solo admin): `dish_not_served`, `wrong_info`, `other`.
- Tabla `public.menu_reports`: `id`, `reporter_id` (a `profiles`, `on delete set null`),
  `restaurant_id`, `dish_id` (nulo si se refiere a toda la carta; `on delete set null`), `reason`,
  `details` (texto libre ≤ 500, solo admin), `status` (`open`, `resolved`, `dismissed`), `created_at`,
  `handled_at`.
- Crear: función `create_menu_report(restaurant, dish, reason, details)`. Exige sesión, restaurante
  público (publicado y verificado), máximo **5 reportes por usuario al día** (`SB429`) y un solo
  reporte abierto por usuario y plato. No acepta perfil de alergias del usuario.
- Admin (`/admin/reportes`): lista agrupada por restaurante y plato con motivo y recuento. Texto libre
  visible. `admin_set_report_status()` y `admin_set_dish_hidden(dish, hidden)`.
- Restaurante: vista `restaurant_report_notices` que solo devuelve, para sus platos, motivo (solo
  graves), recuento de reportes abiertos, fecha y estado. **Nunca `reporter_id` ni `details`.** Se
  muestra en el panel como «N personas han avisado de un posible error en este plato (motivo). Revisa
  su declaración y confirma con tu cocina». Con un mínimo de un aviso (sin umbral: la seguridad pesa
  más que el anonimato estadístico, y la identidad nunca sale).
- Ocultar plato: `dishes.hidden_by_admin boolean`. Las vistas `public_*`, la app y el QR excluyen los
  ocultos. El dueño ve un aviso «Plato oculto por una incidencia reportada» y **no puede
  reactivarlo**: solo el admin, tras revisar. Si hay que volver a mostrarlo, el cambio queda en el
  historial de auditoría.
- Interfaz del comensal: botón «Avisar de un error» en cada plato de la carta (web `/r/[slug]`,
  `/comensal` y app, pantalla del restaurante). Pantalla corta: motivo (obligatorio), texto opcional
  con el aviso «No incluyas datos de salud». Requiere sesión; sin sesión se invita a entrar.
- Tests: pgTAP (ni el restaurante ni otros comensales ven `reporter_id` o `details`, un comensal solo ve
  sus reportes, límite diario, un reporte abierto por plato, vista del restaurante sin campos sensibles,
  plato oculto no sale en las vistas públicas, el dueño no puede quitar `hidden_by_admin`), vitest en
  `core` (enum y validación), Playwright (reportar, ver en admin, ver aviso en el panel, ocultar).

## Cambios de documentación

`CLAUDE.md`: añadir las convenciones nuevas (exportación, auditoría, reportes, `src/reports` en la
cobertura y la mutación), y el enlace al registro de tratamientos. `/privacidad` y `/terminos`:
párrafos sobre exportación, historial de cambios y reportes.

## Lo que queda al implementador

Nombres exactos de rutas, textos concretos en `es.ts` (web y móvil), diseño visual de las pantallas
nuevas con las piezas existentes (`Card`, `ListItem`, `EmptyState`), y el orden de las migraciones
(una por tema: auditoría, reportes, exportación). Cualquier librería nueva en el móvil para compartir
el archivo se evita si la hoja nativa de compartir (`Share`) basta.

## Calls míos para que los revises

- Conservación del historial de auditoría: 3 años (a confirmar con el abogado).
- Límite de exportaciones: 3 al día. Límite de reportes: 5 al día, igual que las solicitudes.
- Los reportes no leves se avisan al restaurante sin umbral mínimo.
- Los reportes exigen cuenta; los QR anónimos no pueden reportar.
- Un plato oculto desaparece de la carta pública, en lugar de aparecer como `sin_datos`.
