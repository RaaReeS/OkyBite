# Registro de actividades de tratamiento de SafeBite

> **BORRADOR pendiente de revisión legal** (fase 8 de la hoja de ruta). Redactado a partir de lo que
> hace el producto hoy, no de asesoría jurídica. Las bases legales, los plazos y las
> transferencias internacionales son **propuestas** que debe confirmar un abogado. No sustituye a la
> política de privacidad (`/privacidad`), que es lo que ve el usuario.
>
> Fecha del borrador: 2026-11-25 · Revisa este documento cada vez que se añada un tratamiento nuevo.

## Responsable y encargados

- **Responsable del tratamiento:** _por completar_ (titular de SafeBite, con su domicilio y email de
  contacto de privacidad). No hay delegado de protección de datos designado.
- **Encargados y destinatarios técnicos:**

| Proveedor                   | Para qué                                                    | Datos que recibe                                   | Ubicación                                               |
| --------------------------- | ----------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------- |
| Supabase                    | Base de datos, autenticación, RLS                           | Todos los datos de las cuentas                     | UE (eu-central-1, Frankfurt)                            |
| Vercel                      | Alojamiento de la web                                       | Peticiones HTTP (IP, cookies de sesión)            | Funciones en `fra1`; empresa de EE. UU.                 |
| Brevo                       | Emails de autenticación y código de dos pasos del admin     | Email del destinatario y contenido del mensaje     | UE (Francia)                                            |
| Groq                        | Lectura de cartas con IA (solo restaurantes)                | Imágenes o texto de la carta, sin datos personales | EE. UU. (DPA y cláusulas tipo; retención cero activada) |
| OpenFreeMap / OpenStreetMap | Mapa de la web y geocodificación de direcciones (Nominatim) | IP y zona del mapa; dirección del establecimiento  | UE / fundaciones abiertas                               |
| Open Food Facts             | Datos de productos envasados                                | Solo el número del código de barras                | Francia                                                 |

## Tratamientos

Cada fila: finalidad · base legal propuesta · datos · destinatarios · plazo de conservación · medidas.

### 1. Cuentas y autenticación

- **Finalidad:** crear la cuenta, iniciar sesión, recuperar la contraseña, enviar emails de servicio.
- **Base legal propuesta:** ejecución del contrato (art. 6.1.b) y términos aceptados al registrarse.
- **Datos:** email, contraseña (cifrada por Supabase Auth), rol, nombre visible opcional, plan,
  fecha de aceptación de los términos.
- **Destinatarios:** Supabase (alojamiento), Brevo (emails).
- **Conservación:** mientras exista la cuenta. Al borrar la cuenta se eliminan en cascada (art. 17).
- **Medidas:** contraseña cifrada, RLS en todas las tablas, el usuario no puede cambiar su rol,
  doble verificación obligatoria para el administrador.

### 2. Perfil de alergias e intolerancias del titular (datos de salud)

- **Finalidad:** filtrar cartas, mapa y productos según las alergias del usuario.
- **Base legal propuesta:** consentimiento explícito (art. 9.2.a), retirable en cualquier momento.
- **Datos:** lista de alérgenos de los 14 del Reglamento (UE) 1169/2011.
- **Destinatarios:** solo el propio usuario. Nunca restaurantes ni otros usuarios.
- **Conservación:** hasta que retire el consentimiento (se borran las alergias) o borre la cuenta.
- **Medidas:** RLS por usuario; el filtro se calcula en el dispositivo o en el servidor con la sesión
  del usuario; la carta pública anónima no guarda nada.

### 3. Perfiles de familia (datos de salud de terceros)

- **Finalidad:** filtrar para varias personas a la vez (hijos, pareja…).
- **Base legal propuesta:** consentimiento del titular como madre, padre o tutor, o con permiso del
  familiar (declaración guardada en `guardian_confirmed_at`); art. 9.2.a. _Pendiente de validar con un
  abogado, sobre todo en el caso de menores._
- **Datos:** nombre o apodo y alergias del familiar.
- **Destinatarios:** solo el titular.
- **Conservación:** hasta que el titular borre el familiar, retire el consentimiento o borre la cuenta.
- **Medidas:** alta solo con `add_family_member`; límite por plan; RLS por titular.

### 4. Cartas de restaurantes

- **Finalidad:** publicar la carta y sus alérgenos declarados.
- **Base legal propuesta:** ejecución del contrato con el establecimiento; interés legítimo en la
  seguridad de los comensales.
- **Datos:** nombre, dirección, teléfono, email de contacto, ubicación, platos y declaraciones. No son
  datos de salud de personas.
- **Destinatarios:** público (solo si está publicado **y** verificado), Nominatim (dirección).
- **Conservación:** mientras exista el restaurante.
- **Medidas:** RLS por propietario; verificación manual del administrador.

### 5. Solicitudes «Pide este restaurante»

- **Finalidad:** priorizar qué restaurantes invitar a SafeBite.
- **Base legal propuesta:** interés legítimo; consentimiento implícito al enviar la solicitud.
- **Datos:** nombre y ciudad del restaurante, asociados a la cuenta del solicitante.
- **Destinatarios:** el administrador solo ve cuántas personas lo pidieron, no quién.
- **Conservación:** mientras exista la cuenta del solicitante.
- **Medidas:** límite de 20 al día; el administrador accede solo a datos agregados.

### 6. Avisos de errores en una carta

- **Finalidad:** corregir información de alérgenos incorrecta (seguridad de los comensales).
- **Base legal propuesta:** interés legítimo en la seguridad alimentaria; el texto libre es opcional.
- **Datos:** autor (cuenta), motivo, texto libre opcional (hasta 500 caracteres) y fecha. El texto
  libre **puede contener datos de salud** si el usuario los escribe, pese al aviso en el formulario.
- **Destinatarios:** el administrador ve el motivo y el texto, **nunca quién avisó**. El restaurante
  recibe solo un recuento anónimo de los avisos graves, sin autor ni texto.
- **Conservación:** el aviso se conserva sin autor si el usuario borra su cuenta; su texto libre se borra
  en ese momento. _Plazo para los avisos resueltos: por definir (propuesta: 12 meses)._
- **Medidas:** límite de 5 al día, un aviso abierto por plato, RLS por autor.

### 7. Historial de cambios de la carta

- **Finalidad:** dejar constancia de quién cambió qué en una carta (prueba ante disputas).
- **Base legal propuesta:** interés legítimo y obligación de acreditar la información alimentaria.
- **Datos:** identificador de la cuenta que hizo el cambio, tipo de actor, plato, valor anterior y
  nuevo, fecha. Sin datos de salud.
- **Destinatarios:** el dueño del restaurante (solo lectura). El administrador, con el rol de servicio.
- **Conservación:** **3 años** (plazo provisional; a confirmar). El identificador del autor se anula si
  borra su cuenta. Una tarea diaria (`pg_cron`) borra lo más antiguo.
- **Medidas:** tabla sin permisos de escritura para usuarios; solo escriben los triggers.

### 8. Importación de cartas con IA

- **Finalidad:** leer fotos, PDF, enlaces o texto de una carta y proponer platos y alérgenos.
- **Base legal propuesta:** ejecución del contrato con el restaurante.
- **Datos:** imágenes o texto de la carta; no se guardan. Los alérgenos propuestos no cuentan hasta que
  el dueño los confirma.
- **Destinatarios:** Groq (EE. UU.), con DPA, cláusulas tipo de la UE y retención cero activada.
- **Conservación:** el proveedor no entrena con los datos ni los conserva por defecto.
- **Medidas:** límite de 5 lecturas al día por restaurante; solo cuentas de restaurante.

### 9. Mapa y ubicación

- **Finalidad:** mostrar restaurantes cercanos.
- **Base legal propuesta:** consentimiento (permiso del navegador o del móvil).
- **Datos:** la ubicación se usa **solo en el dispositivo**: no se envía ni se guarda. OpenFreeMap recibe
  la IP y la zona del mapa.
- **Conservación:** no se conserva.

### 10. Escáner de productos

- **Finalidad:** semáforo de alérgenos de productos envasados.
- **Base legal propuesta:** ejecución del servicio solicitado por el usuario.
- **Datos:** solo el número del código de barras sale hacia Open Food Facts. El historial de productos
  escaneados vive en el móvil y se borra al borrar la cuenta.

### 11. Exportación de datos del usuario

- **Finalidad:** atender el derecho de portabilidad (art. 20).
- **Datos:** los de los tratamientos 1 a 6 que pertenecen al usuario. Se registra solo la fecha y el
  usuario de cada exportación para limitar el uso a 3 al día.
- **Conservación:** el registro de uso se borra con la cuenta.

## Derechos de las personas

| Derecho                         | Cómo se atiende hoy                                                |
| ------------------------------- | ------------------------------------------------------------------ |
| Acceso y portabilidad (15, 20)  | «Descargar mis datos» en web y app (`export_my_data`).             |
| Supresión (17)                  | «Borrar mi cuenta» en web y app (`delete_own_account`).            |
| Retirada del consentimiento     | «Retirar consentimiento y borrar mis alergias» en web y app.       |
| Rectificación (16)              | El usuario edita su perfil y su familia; el restaurante, su carta. |
| Oposición y limitación (18, 21) | Por contacto con el responsable; _canal por definir_.              |

## Pendientes antes del piloto

- Completar responsable, domicilio y canal de contacto.
- Firmar o revisar los DPA con Supabase, Vercel, Brevo y Groq, y valorar la evaluación de impacto
  (art. 35) por el tratamiento de datos de salud a escala.
- Confirmar bases legales, plazos (historial de 3 años, avisos resueltos) y el régimen de menores.
- Vercel Hobby no permite uso comercial: pasar a un plan comercial y a dominio propio.
