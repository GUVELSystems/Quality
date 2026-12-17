# Migración a GUVEL Quality v2 (sin perder registros)

La v2 trae el diseño nuevo (barra superior, cursor neón, ajustes), **Yume AI**, reportes en **HTML interactivo**, el rol **Supervisor** con permisos corregidos, datos de producto en formatos (parte, producto, línea, cliente), **turno** en auditorías y el **Kiosko con etiquetas** (QR, código de barras y ficha pública `pieza.html`).

## ¿Se conservan los registros?

**Sí.** Los registros viven en Supabase, no en GitHub. Publicar el código nuevo no borra datos, y los SQL de esta versión **solo agregan**:

| Archivo | Qué hace | ¿Toca registros? |
|---|---|---|
| `supabase/diagnostico.sql` | Cuenta los registros de cada tabla y muestra cómo están hoy reglas, políticas y funciones | No, solo lectura |
| `supabase/26_supervisor_and_permissions.sql` | Solo completa lo que falte: rol `supervisor`, etapas del 8D y sus columnas. A `findings_select` le agrega "o lo creé yo", y a `actions_select` "o soy responsable de la acción". Conserva completas las reglas actuales | No. Solo amplía lectura de lo propio |
| `supabase/28_workflow_transfer_fix.sql` | Restaura la regla de producción: cualquier persona de calidad puede trasladar un hallazgo. Conserva las etapas nuevas del 8D | No |
| `supabase/29_piece_public_status.sql` | Función `piece_status`: la ficha del QR muestra "Registrado · En espera de resultados" o "Registro · Resultados disponibles" con descarga del PDF. Solo consulta por el id secreto del QR y no expone correos ni comentarios | No |
| `supabase/30_inspection_record_corrections.sql` | Columnas `edited_at`, `edited_by` y `edit_log` en `inspection_records`, más un permiso adicional para que **solo el administrador** de la empresa corrija un Registro ya enviado. Las reglas actuales no se tocan. En *Messages* lista los triggers de la tabla | No. Los registros actuales quedan con historial vacío |
| `supabase/31_gauge_conditions_kiosk_balloons.sql` | Columna `gauge` (equipo de medición) en las características, `temperature` y `humidity` en los registros, y la función pública `inspection_kiosk_balloons` para que el Kiosko muestre los globos del número de parte (solo No. y descripción). Además, actualiza `piece_status` para que el PDF de la ficha del QR incluya esos datos | No. Solo columnas vacías y funciones |
| `supabase/32_kiosk_new_part.sql` | Columna `new_part` en `inspection_requests`; `format_id` deja de ser obligatorio y se agrega un permiso para que el Kiosko registre un **número de parte nuevo** (sin formato, solo en estado pendiente). En *Messages* lista las políticas y triggers de la tabla | No. Las solicitudes actuales quedan con `new_part = false` |
| `supabase/33_role_permissions_fix.sql` | Permisos por rol: quien **traslada** un hallazgo lo sigue viendo (antes fallaba para auditor/supervisor); el personal puede **leer** catálogos (formatos, clases, áreas…); nadie cambia su empresa o rol de plataforma desde la app; solo un Administrador aprueba el acceso de Soporte; cada quien borra solo sus evidencias (Manager/Admin todas); el historial de hallazgos solo se agrega; no se reinicia el traslado ni se autorrevisa un reporte. En *Messages* lista las políticas de Quality Control | No. Solo políticas y funciones |
| `supabase/34_qc_supervisor_send.sql` | Quality Control: el **Supervisor** puede atender, capturar y **confirmar y enviar** los dimensionales (antes salía "No tienes permisos"). Agrega políticas para admin/manager/supervisor solo dentro de su empresa; un registro ya enviado lo sigue corrigiendo solo el admin. En *Messages* lista las políticas restrictivas y triggers de las tablas de inspección. **Después**, pega `docs/pegar-en-supabase/notify-inspection.ts` en la función `notify-inspection` para que el correo incluya los archivos adicionales | No. Solo políticas y una función |
| `supabase/35_inspection_request_cancel.sql` | Quality Control: **Cancelar solicitud** (la "×" junto a Atender). Agrega 3 columnas vacías a `inspection_requests` (`cancel_reason`, `cancelled_at`, `cancelled_by`), permite el estado `cancelada` conservando los estados existentes, deja cancelar solo solicitudes **pendientes** a admin/manager/supervisor de su empresa, y la página del QR muestra "Solicitud cancelada" sin revelar el motivo. Correr **después de 32, 33 y 34**. Se puede correr dos veces. | No |
| `supabase/27_part_line_shift_kiosk.sql` | Agrega 4 columnas vacías a `forms`, `shift` a `audits` y la función `kiosk_request_code` | No |

Los dos SQL van dentro de una **transacción**: si algo no encaja, Postgres se detiene y **no aplica nada**. Ninguno usa `DROP TABLE`, `DELETE`, `TRUNCATE` ni `UPDATE` sobre datos.

## Orden (importante)

> El portal v2 envía la columna `shift` al crear auditorías. Si publicas el código **antes** de correr el SQL, crear auditorías fallará hasta que lo corras. Primero el SQL y después GitHub.

### 1 · Respaldo

- **Plan Pro o superior:** *Database → Backups*. Confirma que existe el respaldo de hoy, o crea un *restore point* si tienes PITR.
- **Plan Free:** no tiene respaldos descargables. Corre `supabase/respaldo.sql` en el *SQL Editor* y exporta el resultado con *Export → CSV*.
  - Trae todos los registros de cada tabla en JSON.
  - Incluye la definición exacta de las funciones, políticas y reglas que reemplaza el archivo 26, listas para volver a pegarse.
  - Guárdalo fuera del repositorio, porque contiene datos de la empresa.

### 2 · Diagnóstico ANTES

En el *SQL Editor* corre `supabase/diagnostico.sql`. Exporta el resultado como CSV y guárdalo como `diagnostico_antes.csv`.

Revisa estas secciones:
- **`roles_en_uso`**: solo debe haber `admin`, `manager`, `supervisor`, `auditor` y `viewer`.
- **`etapas_en_uso`**: todas deben estar en la lista de `findings_status_check` de `26_…sql`.
- **`definicion`**: compara `is_staff`, `enforce_finding_workflow`, `findings_select` y `actions_select` con las de `26_…sql`. Si producción tiene reglas **más nuevas** que este repositorio, por ejemplo porque se pegaron cambios a mano en el SQL Editor, detente y revisa antes de seguir. El archivo 26 las reemplaza.

### 3 · Migrar

En el *SQL Editor*, cada archivo en su propia pestaña:
1. `supabase/26_supervisor_and_permissions.sql`
2. `supabase/27_part_line_shift_kiosk.sql`

Cada uno debe terminar en *Success*. Si alguno marca error, no se aplicó nada de ese archivo: copia el mensaje y revisa antes de continuar.

### 4 · Diagnóstico DESPUÉS

Corre otra vez `diagnostico.sql` y compáralo con el de antes:
- **`registros`**: los mismos números en todas las tablas.
- **`columna_v2`**: todas en `existe`.
- **`funcion`**: `kiosk_request_code(uuid)` en `existe`.

### 5 · Publicar el código

Copia el contenido del ZIP **encima** de tu repositorio, sobrescribiendo. No borres primero la carpeta: así se conservan los archivos que el ZIP no trae, como `wrangler.jsonc`, `.assetsignore`, `CNAME` u otros. Después:

```bash
git add -A
git commit -m "GUVEL Quality v2: diseño, Yume AI, reportes HTML, Supervisor, Kiosko con etiquetas"
git push
```

### 6 · Revisión rápida en producción

- Abre el portal y recarga con Ctrl+F5. El service worker cambió a `gq-shell-v2`, así que los teléfonos toman la versión nueva solos.
- Con un usuario de cada rol confirma qué ve y qué puede hacer. Haz pruebas especiales con un **Supervisor** y un **Auditor**.
- Crea un formato con número de parte y una auditoría con turno.
- Kiosko (`/kiosk.html`): envía una solicitud. El folio de la etiqueta debe verse como `SOL-AAAA-NNNN`. Escanea el QR para abrir la ficha.

## Edge Functions

No hay que volver a desplegar ninguna. `invite-user` ya acepta `supervisor` en la versión de `docs/pegar-en-supabase/`. Si la versión desplegada es la de `supabase/functions/`, vuelve a pegarla desde `docs/pegar-en-supabase/invite-user.ts`.

## Si algo sale mal

- **Código:** `git revert HEAD` y `git push` regresan al portal anterior. Las columnas nuevas no molestan al código viejo, que simplemente las ignora.
- **Base de datos:** los SQL no tocaron registros. Si hiciera falta volver atrás en reglas o permisos, restaura el respaldo del paso 1.

## Qué cambió en el código

- **Nuevos:**
  - `css/sage.css`, `css/yume.css`
  - `js/sage.js`, `js/yume.js`, `js/reports.js`, `js/label/*`
  - `pieza.html`, `assets/yume-ai.gif`
  - `supabase/26_…`, `supabase/27_…`, `supabase/diagnostico.sql`, este documento
- **Modificados:**
  - `index.html`, `kiosk.html`, `service-worker.js`, `README.md`, `css/base.css`
  - `js/main.js`, `js/router.js`, `js/db.js`, `js/i18n.js`, `js/inbox.js`, `js/pdf.js`, `js/scope.js`, `js/seed.js`
  - `js/modules/audits.js`, `config.js`, `findings.js`, `findings-internal.js`, `forms.js`, `inspections.js`
  - `supabase/functions/invite-user/index.ts`
