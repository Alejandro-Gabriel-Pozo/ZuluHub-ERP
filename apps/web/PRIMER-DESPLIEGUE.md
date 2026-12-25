# Puesta en marcha y primer despliegue de Pedernal (guía del dueño y lista de chequeo)

Esta guía es la §6.3 del plan (`Pedernal-docs/11-especificaciones/web-armazon-y-despliegue.md`) completada con lo que
quedó construido en W6 y puesta al día contra `main` el 2026-11-04 (migración requerida `0019`, facturación `disponible`,
flujo «Cargar entorno»). Lo que sigue sin poder comprobarse leyendo código está marcado **NO VERIFICADO**.
**El despliegue automático está encendido SOLO para la rama de Git `preview`** (`git.deploymentEnabled` por rama en
`apps/web/vercel.json`; decisión del dueño, 2026-11-05). `main` (producción) y cualquier otra rama quedan APAGADAS: un push
ahí no publica nada. Encender producción es otra decisión del dueño y el ÚLTIMO paso de esta guía (más abajo, marcado).

**Reglas que valen en todos los pasos**

- Ningún valor de variable, clave ni cadena de conexión pasa por el repositorio, por un chat ni por un informe. Los
  valores los cargás vos en Vercel, en Neon y en los Environments de GitHub. En esta guía solo hay **nombres**.
- Producción y Preview llevan valores **distintos** (otra base, otras claves, otro cliente de Google).
- Vercel **nunca** tiene la cadena del dueño de la base. La compilación **nunca** migra: migra el workflow manual
  `migrar.yml`, con tu aprobación.
- Lo que no se pudo comprobar sin Vercel está marcado **NO VERIFICADO**. Cada uno tiene su chequeo en la sección C.

---

## A. Qué hay listo en el repositorio

| Pieza                                                        | Dónde                                                                            | Qué hace                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configuración de Vercel                                      | `apps/web/vercel.json`                                                           | Región `gru1`, despliegue automático encendido solo para la rama `preview` (`main` y el resto apagadas), un cron cada 5 minutos (`*/5`). Vercel la lee desde la carpeta raíz del proyecto (`apps/web`).                                                                                                                                                                                                                                                            |
| Cron de trabajos                                             | `app/api/trabajos/cron`                                                          | Dos entradas en UTC (Argentina es UTC-3): `*/15 10-16 * * *` (cada 15 minutos de 07:00 a 13:45 de Argentina) y `0 0,2,4,6,8,17,19,21,23 * * *` (cada 2 horas el resto del día; exige plan Pro de Vercel para el primer cliente, no para el primer despliegue ni las pruebas; los previews no ejecutan crons): encola la reconciliación fiscal, despacha la cola (mails, reintentos) y barre las sesiones. Solo responde con `CRON_SECRET`; sin él, 401 sin cuerpo. |
| Despacho inmediato                                           | `servidor/despacho-inmediato.ts`                                                 | `despacharDespuesDeConfirmar(ids)` y `despacharPorClavesDespuesDeConfirmar` (con `after()` de Next): las acciones que encolan los usan para que salga en segundos; el cron es el respaldo. Hoy solo lo llama emitir un comprobante.                                                                                                                                                                                                                                |
| Salud                                                        | `app/api/salud`                                                                  | `{"ok":true}` (200) o `{"ok":false}` (503), sin ningún detalle. Hace un `SELECT 1` con el rol limitado de la aplicación.                                                                                                                                                                                                                                                                                                                                           |
| Guarda de migración                                          | `src/composicion/guarda-de-migracion.ts`                                         | Si la base no tiene la migración que el código necesita (`MIGRACION_REQUERIDA`), toda la app responde «En mantenimiento» (503 con una referencia `PD-…`) en vez de fallar a mitad de una factura. Vuelve sola, a los pocos segundos, apenas se migra.                                                                                                                                                                                                              |
| Migrar la base                                               | `.github/workflows/migrar.yml`                                                   | Workflow manual. `produccion` y `preview` piden tu aprobación; antes de aplicar en producción crea la rama de respaldo `antes-de-<NNNN>` en Neon (obligatoria: sin `NEON_API_KEY` y `NEON_PROJECT_ID` o si no se puede crear, **no se migra producción**) y después instala la clave de contexto (si cargaste `PEDERNAL_CLAVE_CONTEXTO`).                                                                                                                          |
| Cargar el entorno de Vercel (lo que se genera solo)          | `.github/workflows/cargar-entorno.yml`, `npm run cargar-entorno`                 | Workflow manual. Genera y carga en Vercel, como sensibles y sin sobrescribir nada, los secretos que no dependen de vos (sección B.4 bis). `produccion` y `preview` piden tu aprobación.                                                                                                                                                                                                                                                                            |
| Cargar el entorno de la consola de plataforma (solo preview) | `.github/workflows/cargar-entorno-consola.yml`, `npm run consola:cargar-entorno` | Workflow manual, solo `preview`, con tu aprobación. Genera y carga en `pedernal-plataforma` sus claves y cadenas sin mostrar valores, y **reemplaza el secreto de invitaciones también en esta web** (queda igual en las dos). Pasos en `apps/plataforma/PRIMER-DESPLIEGUE.md`, 3.1. Tras correrlo: redesplegar y reenviar las invitaciones pendientes de preview.                                                                                                 |
| Instalar la clave de contexto                                | `npm run instalar-clave`                                                         | Instala en la base la clave con la que se firma el contexto. Idempotente. Lo usa el workflow y también sirve en tu terminal.                                                                                                                                                                                                                                                                                                                                       |
| Migrar / dar LOGIN a los roles / cargar Vercel               | `npm run migrar -- --ver \| --aplicar \| --preparar-roles [--vercel …]`          | Ya existía (tanda 4/5). Ver la sección B.4.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Un freno contra encender el despliegue de paso               | `test/arquitectura/vercel-json.test.ts`                                          | Falla si `deploymentEnabled` enciende `main` o cualquier rama que no sea `preview` sin cambiar a propósito la constante `RAMAS_CON_DESPLIEGUE_APROBADO_POR_EL_DUENO` del mismo archivo.                                                                                                                                                                                                                                                                            |

**Ya está** (verificado contra `main`, 2026-10-22; la facturación, al 2026-11-04): los scripts `npm run plataforma:primer-admin` y
`npm run plataforma:caso` (más `plataforma:baja-admin` y `plataforma:resetear-segundo-factor`), los casos de uso de
plataforma de marca, plan y alta de empresa (M5/M6) y el enchufe de la resolución de hosts a la base
(`apps/web/servidor/fuente-de-puertas.ts` usa la puerta pública REAL: si falta la cadena `PEDERNAL_DB_PUBLICO` el pedido
falla cerrado y la puerta muestra la neutra).

Las pantallas del facturador (comprobantes, emitir, configuración fiscal con certificado de ARCA y puntos de venta) ya están
en la web: figuran en la lista de rutas de `npm run build:web` (verificado 2026-11-04). El módulo `facturacion` está
`disponible` en `src/capacidades/modulos/catalogo.ts` (línea 118-119, «dueño, 2026-11-04, para probarla contra ARCA en
homologación»); **no nace activo para nadie**: la plataforma lo activa empresa por empresa (sección E, paso 5).

**Todavía NO está** (y por eso el primer cliente no puede entrar aún; ver la sección E): lo que depende de vos (rama
`preview` de Neon, Environments de GitHub, proyecto y variables de Vercel, cliente de Google, dominios).

---

## B. Pasos del dueño, en orden

> Cada paso dice qué hacés, dónde y qué tiene que pasar. Los pasos 1 a 5 no tocan la aplicación: se pueden hacer antes
> de que exista ningún despliegue.

### B.1 GitHub: los dos Environments

Settings → Environments → New environment. Dos, con estos nombres exactos:

| Environment  | Revisores obligatorios | Ramas permitidas | Secretos (Environment secrets)                                                                                                 |
| ------------ | ---------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `produccion` | **Vos** (obligatorio)  | solo `main`      | `PEDERNAL_DB_DUENO_DIRECTA`, `NEON_API_KEY`, `NEON_PROJECT_ID` (obligatorios); `PEDERNAL_CLAVE_CONTEXTO` (opcional, ver abajo) |
| `preview`    | **Vos** (obligatorio)  | solo `main`      | `PEDERNAL_DB_DUENO_DIRECTA` (obligatorio, de la rama `preview` de Neon); `PEDERNAL_CLAVE_CONTEXTO` (opcional, la de Preview)   |

- `PEDERNAL_DB_DUENO_DIRECTA`: la cadena de conexión del **dueño** de esa base, **directa** (en Neon: Connect, y apagar
  «Connection pooling» antes de copiarla). Con el host del pooler (`-pooler`) el workflow se niega a migrar.
- `PEDERNAL_CLAVE_CONTEXTO`: la clave de firma de esa rama, **la misma** que cargás en Vercel para el mismo entorno (B.4).
  Si el Environment no la tiene, el workflow no instala ninguna clave.
- `NEON_API_KEY` y `NEON_PROJECT_ID` (solo `produccion`, **obligatorios**): para la rama de respaldo `antes-de-<NNNN>` antes de migrar.
  Sin ellos, o si el respaldo no se puede crear, **no se migra producción** (decisión del dueño, 25/11/2026: sin respaldo no se migra).
  **Ojo con la rama:** esa exigencia está en el `migrar.yml` de la rama de integración (`integracion/modulos-v2`). El `migrar.yml` que hoy está en `main` es el anterior: con `NEON_API_KEY` y `NEON_PROJECT_ID` crea el respaldo, pero sin ellos **migra igual, sin respaldo** (solo avisa). El respaldo obligatorio llega a `main` con el PR final de la rama de integración; hasta entonces, no corras `produccion` desde `main` sin esos dos secretos cargados.
- Revisá que «Required reviewers» de `produccion` **y de `preview`** sea solo vos (decisión del dueño, 2026-11-04) y que
  «Deployment branches» sea solo `main` en los dos: eso es lo que protege el secreto de verdad.
- El workflow `migrar-base.yml` se retiró (decisión del orquestador por delegación del dueño, 2026-11-06): `migrar.yml`
  tiene 11 corridas (8 exitosas, 2 fallidas y 1 cancelada; las últimas 7 seguidas salieron bien) y `migrar-base.yml` nunca corrió. En GitHub quedan sus Environments `neon-preview` y
  `neon-production` y su secreto `PEDERNAL_DB_MIGRACIONES`: borralos vos (Settings → Environments) para que haya una sola puerta.

### B.2 Neon: las ramas

**Producción:** proyecto `frosty-pond-14815728` (organización `Pedernal`), rama `production` (la de los clientes; hoy NO protegida: la protección exige un plan pago de Neon y se activa al pasar a Launch, antes del primer cliente real; mientras tanto la cerradura es `migrar.yml`, que solo lista y crea ramas, y la prueba `test/arquitectura/workflows-y-neon.test.ts`), región `aws-sa-east-1`, Postgres 18.
**Al pasar a un plan pago: proteger la rama `production`.**

**Preview y desarrollo:** proyecto `flat-flower-36030007`, rama `preview` (sin datos de clientes, para las pruebas). La rama `production` vieja de ese proyecto tiene datos de
prueba, no es la de los clientes y no se usa como producción. El `NEON_PROJECT_ID` del Environment `produccion` tiene que ser el del proyecto de producción.

### B.3 Aplicar las migraciones (con el workflow, nunca desde Vercel)

Actions → **Migrar (preview y producción)** → Run workflow (siempre desde `main`):

1. Ambiente `preview`, acción `ver`: lista lo aplicado y lo pendiente. No cambia nada.
2. Ambiente `preview`, acción `aplicar`, confirmación `MIGRAR PREVIEW`.
3. Lo mismo en `produccion`: acción `ver`; después `aplicar` con la confirmación `MIGRAR PRODUCCION`. Te llega el pedido de
   aprobación; antes de aprobar, mirá en el registro del paso «Ver qué falta aplicar» qué se va a aplicar.

**Permiso de la guarda:** la guarda de migración lee de la tabla `migracion` solo la columna `nombre`, con el rol
`pedernal_app`. Ese permiso lo da la migración **0013** (permisos mínimos, `GRANT SELECT (nombre) ON migracion`): hasta que se
aplique en una base, esa base muestra «En mantenimiento» aunque todo esté bien. Por eso aplicá **todas las migraciones
pendientes** en `preview` y en `produccion` **antes** de encender el despliegue. `MIGRACION_REQUERIDA` vale lo que diga el código
(`src/composicion/guarda-de-migracion.ts`) y una prueba la mantiene igual a la última de `migraciones/`: esta guía no copia el
número, porque se desactualiza con cada migración nueva; si esta guía dice otra cosa, manda el código. «Ver» del workflow
te dice qué falta.

**Sellos y plantillas de permisos (H4b).** Cada migración que ya corrió en una base se «sella» en `migraciones/selladas.json` (su checksum);
una prueba falla si el archivo de una migración sellada cambia. **El mismo día del primer `aplicar` de la `0094` en cualquier base
(`preview` incluida), el PR que la sella se mergea ANTES de aplicar**: `npm run sellar:migraciones -- 0094_permisos_configurables.sql`. Sin
ese PR la semilla de la `0094` sigue editable y una acción nueva podría entrar por el camino equivocado. Una acción nueva de cualquier
módulo llega a las plantillas por la sincronización que corre el propio `aplicar` (después de las migraciones; solo suma, nunca quita ni
repone): para eso, quien agrega la acción corre `npm run semilla:plantillas -- --declaracion` y sube `migraciones/plantillas-declaradas.json`
(una prueba falla si no coincide con el código).

### B.4 Roles de la base y variables de Vercel

`LOGIN` y contraseña de los roles `pedernal_app`, `pedernal_trabajos`, `pedernal_publico` y `pedernal_autenticacion`, **en cada
rama de Neon** (`preview` y `production`). El comando que ya existe lo hace y, con `--vercel`, escribe las contraseñas
directamente en las variables de Vercel (tipo sensible), sin mostrártelas:

```text
# En tu terminal (nunca en un archivo del repositorio). Las dos variables van cargadas en la terminal:
#   PEDERNAL_DB_MIGRACIONES = la cadena DIRECTA del dueño de la rama (la misma que el secreto de B.1)
#   PEDERNAL_VERCEL_TOKEN   = un token de Vercel con alcance al equipo «alepozod» y vencimiento corto
npm run migrar -- --preparar-roles --con-autenticacion --vercel preview
npm run migrar -- --preparar-roles --con-autenticacion --vercel production --confirmo production
```

Dos avisos importantes:

- `--preparar-roles` **también aplica las migraciones pendientes** (es parte de lo que hace). En producción, corré primero el
  workflow (B.3: aprobación y respaldo) y recién después este comando, que ya no va a encontrar nada pendiente.
- **No uses `--secretos` para la clave de contexto** (el workflow de B.4 bis sí la instala bien). Ese modo genera `PEDERNAL_CLAVE_CONTEXTO` y la carga en Vercel como
  sensible (no se puede volver a leer) y **no la instala en la base**: sin la clave instalada en `contexto_clave`, la base
  rechaza todo contexto firmado. En su lugar, generá la clave vos y usala en los dos lados:
  1. En tu terminal: `node -e "console.log('1:' + require('node:crypto').randomBytes(32).toString('hex'))"` (formato
     `<kid>:<64 dígitos hexadecimales>`). Es un secreto: no lo pegues en ningún chat ni archivo.
  2. Cargala como `PEDERNAL_CLAVE_CONTEXTO` en Vercel (el entorno que corresponda) **y** como secreto
     `PEDERNAL_CLAVE_CONTEXTO` del Environment de GitHub (`produccion` o `preview`).
  3. Corré `migrar.yml` con `aplicar`: instala esa clave en la base de esa rama. Para rotarla, se genera una con otro `kid`
     (`2:…`) y se repite; la anterior queda instalada hasta que se la retire.

### B.4 bis Cargar de una vez las variables que se generan solas (workflow, sin terminal)

El workflow **Cargar entorno (preview y producción)** genera al azar y carga en Vercel (como **sensibles**, solo en el entorno
elegido) las variables que no dependen de vos: `PEDERNAL_SECRETO_INVITACIONES`, `PEDERNAL_AUTH_SECRETO_EMPRESA`, `CRON_SECRET`,
`PEDERNAL_CLAVE_CERTIFICADOS` y `PEDERNAL_CLAVE_CONTEXTO`. No muestra ningún valor: ni en el registro, ni en el informe, ni a vos.

- **Lo que cargás UNA vez** (Settings → Environments → cada Environment → Secrets): `PEDERNAL_VERCEL_TOKEN`, un token de Vercel con
  alcance al equipo `alepozod` y vencimiento corto. `PEDERNAL_DB_DUENO_DIRECTA` ya lo cargaste en B.1. El proyecto y el equipo de
  Vercel no son secretos y están en el código: no hay variables que cargar.
- **Cómo se corre**: Actions → Cargar entorno (preview y producción) → Run workflow (siempre desde `main`). Elegís el ambiente y
  escribís `CARGAR PREVIEW` o `CARGAR PRODUCCION`. Te llega el pedido de aprobación en los dos ambientes (revisor obligatorio en `preview` y en `produccion`), igual que en
  `migrar.yml`. La casilla «dar LOGIN a los roles» viene **apagada** por defecto (`default: false` en `cargar-entorno.yml`): sin tildarla,
  el flujo solo CREA en Vercel lo que falta y no borra ni cambia nada. Las cadenas `PEDERNAL_DB_APP`, `PEDERNAL_DB_TRABAJOS`,
  `PEDERNAL_DB_PUBLICO` y `PEDERNAL_DB_AUTENTICACION` **no** las genera «Cargar entorno»: las carga esa casilla (tildada) o el
  comando de B.4 desde tu terminal. Sin ellas la app no sirve.
  La casilla opcional «dar LOGIN a los roles» **cambia y BORRA cosas**: hace antes lo de B.4 (`--preparar-roles
--con-autenticacion --vercel`) sin mostrar contraseñas, y eso (1) da LOGIN a los roles con contraseñas **nuevas**, (2) **borra**
  de Vercel, en ese entorno, `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, todo `POSTGRES_*`, todo `BETTER_AUTH_*`, `AUTH_SECRET`,
  `AUTH_URL` y `PEDERNAL_DB_MIGRACIONES` (si una vale también para el otro entorno, solo se le quita este) y (3) el comando
  **aplica las migraciones pendientes**, sin la rama de respaldo de `migrar.yml`. Por eso el workflow se corta antes si hay
  migraciones pendientes (corré primero `migrar.yml`); una que apareciera justo en el medio se aplicaría igual. Si una carga de
  contraseñas falla a la mitad, las que no llegaron a Vercel **no se muestran**: hay que repetir con `--rotar` desde tu terminal.
  El workflow comparte el grupo de concurrencia `migrar-<ambiente>` con `migrar.yml`: no corren a la vez para el mismo entorno
  (GitHub guarda una sola corrida en espera por grupo).
- **Nunca sobrescribe.** Si una variable ya existe en Vercel para ese entorno (se mira por nombre), la saltea y dice «ya existía».
  Repetir el workflow es seguro. `PEDERNAL_CLAVE_CERTIFICADOS` **no se puede rotar** (cambiarla deja ilegibles los certificados
  cargados) y, como nadie la ve, **no queda copia** (decisión del dueño, 2026-11-04): si se borra de Vercel, se repite el trámite
  del certificado.
- **La clave de contexto** se instala primero en la base de esa rama y recién después se carga en Vercel; si la instalación falla,
  no se carga. Si la base **ya tiene** una clave y Vercel no tiene `PEDERNAL_CLAVE_CONTEXTO`, el workflow **se detiene sin cambiar
  nada**: no la copia a Vercel ni genera otra (reemplazarla dejaría a la aplicación sin poder firmar). Lo decidís vos (cargar a mano la que tengas guardada, o
  rotar con otro `kid`, como en B.4). Sin `PEDERNAL_DB_DUENO_DIRECTA` en el Environment, esta clave queda para vos y las otras se cargan igual.
  Si la clave quedó instalada en la base pero Vercel no la aceptó, el informe lo dice y la corrida siguiente se detiene por lo
  mismo: también lo decidís vos.
  Con este flujo el secreto `PEDERNAL_CLAVE_CONTEXTO` del Environment de GitHub (B.1) no hace falta: si lo tenés, borralo,
  porque `migrar.yml` intentaría instalar ese valor con el mismo `kid 1` y fallaría.
- **Lo que sigue siendo a mano** (el workflow solo dice si ya está o falta, por nombre): `PEDERNAL_RESEND_API_KEY`,
  `PEDERNAL_CORREO_REMITENTE`, `PEDERNAL_NOMBRE_DE_MARCA`, `PEDERNAL_URL_BASE`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.
- **Lo que informa**: una lista de nombres con «creada» o «ya existía», las de arriba, y cuáles de «Lo que NO debe existir» (B.5)
  están en el entorno. El flujo no borra nada de eso (la casilla de los roles sí, porque es lo que hace el comando de B.4). La
  corrida termina en rojo mientras quede algo sin cargar o algo prohibido en el entorno.
- **La protección real de los secretos es configuración de GitHub que el código no puede verificar.** Revisala en Settings →
  Environments: **«Deployment branches: solo `main`» en AMBOS Environments** (`preview` y `produccion`) y **revisor obligatorio
  (vos) en AMBOS** (decisión del dueño, 2026-11-04: `preview` también lleva revisor). Sin ese revisor, quien tenga permiso de
  escritura en el repositorio y corra el workflow desde `main` lo dispararía sin aprobación, con el token de Vercel y la cadena
  del dueño de la base de ese Environment. El token de Vercel es **de equipo** (alcance a `alepozod`): un token cargado en `preview` también puede escribir en Production; por eso conviene
  vencimiento corto y revisar quién tiene acceso al repositorio.
- **NO VERIFICADO**: que Vercel rechace (409) crear una variable que ya existe cuando no se pide `upsert`. El Vercel de las
  pruebas lo hace; en el primer uso real, el informe lo va a decir si no.

### B.5 Variables de entorno de Vercel (solo nombres)

Settings del proyecto `pedernal-erp` → Environment Variables. **Production** y **Preview** con valores distintos. La lista
sale de `NOMBRES_DE_ENTORNO` en `src/composicion/entorno.ts` (verificada contra `main` el 2026-11-04: son **exactamente
estas 15**) y la columna «Quién la carga» sale de `VARIABLES_GENERABLES` y `VARIABLES_A_MANO`
(`src/adaptadores/vercel/`) y de lo que escribe `--preparar-roles`:

| Nombre                               | Para qué                                                                                                                                                                                                      | Quién la carga                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `PEDERNAL_CLAVE_CONTEXTO`            | Firmar el contexto; la misma clave se instala en `contexto_clave` de esa rama                                                                                                                                 | Vos (B.4, a mano) o workflow (B.4 bis)              |
| `PEDERNAL_SECRETO_INVITACIONES`      | Firmar los enlaces de invitación                                                                                                                                                                              | Workflow (B.4 bis), `--secretos` o a mano           |
| `PEDERNAL_CLAVE_CERTIFICADOS`        | Cifrar claves de ARCA (`<kid>:<64 hex>`, distinta de la de contexto). Solo la pide lo fiscal                                                                                                                  | Vos (B.4, a mano) o workflow (B.4 bis)              |
| `PEDERNAL_RESEND_API_KEY`            | Mandar mails (Resend)                                                                                                                                                                                         | Vos                                                 |
| `PEDERNAL_CORREO_REMITENTE`          | Remitente de los mails                                                                                                                                                                                        | Vos                                                 |
| `PEDERNAL_NOMBRE_DE_MARCA`           | Nombre que firma el mail hasta que existan los mails por marca                                                                                                                                                | Vos                                                 |
| `PEDERNAL_URL_BASE`                  | Origen de los enlaces del mail (por ejemplo, el host de la app del entorno)                                                                                                                                   | Vos                                                 |
| `PEDERNAL_RESEND_WEBHOOK_SECRET`     | Secreto con que Resend firma el webhook del correo recibido (`whsec_…`, de Resend → Webhooks). Sin él, la ruta del correo recibido contesta 503                                                               | Vos                                                 |
| `PEDERNAL_DOMINIO_DE_RESPUESTAS`     | Dominio donde llegan las respuestas a los pedidos de pago (`p-<token>@<dominio>`), el mismo del `Reply-To`                                                                                                    | Vos                                                 |
| `PEDERNAL_SERVIDOR_DE_AUTENTICACION` | **Opcional.** Identificador del servidor receptor que aparece al principio de `authentication-results` de un correo recibido real. Sin él, ninguna respuesta se marca confiable (todas quedan «desconocidas») | Vos, después de mirar un correo real en preview     |
| `PEDERNAL_DB_APP`                    | Cadena **con pooler** del rol `pedernal_app`                                                                                                                                                                  | Comando de roles (B.4) o casilla de roles (B.4 bis) |
| `PEDERNAL_DB_TRABAJOS`               | Cadena con pooler del rol `pedernal_trabajos`                                                                                                                                                                 | `--preparar-roles --vercel`                         |
| `PEDERNAL_DB_PUBLICO`                | Cadena con pooler del rol `pedernal_publico` (resolver la marca por host)                                                                                                                                     | `--preparar-roles --vercel`                         |
| `PEDERNAL_DB_AUTENTICACION`          | Cadena con pooler del rol `pedernal_autenticacion`                                                                                                                                                            | `--preparar-roles --con-autenticacion --vercel`     |
| `PEDERNAL_AUTH_SECRETO_EMPRESA`      | Secreto de la sesión de la app de empresa (texto largo al azar)                                                                                                                                               | Workflow (B.4 bis) o vos                            |
| `GOOGLE_CLIENT_ID`                   | Cliente OAuth de Google (uno para Production y otro para Preview)                                                                                                                                             | Vos                                                 |
| `GOOGLE_CLIENT_SECRET`               | Ídem                                                                                                                                                                                                          | Vos                                                 |
| `CRON_SECRET`                        | Autoriza la llamada del cron de Vercel. **Al menos 16 caracteres y 10 distintos**, sin espacios                                                                                                               | Workflow (B.4 bis) o vos (al azar, largo)           |

Las de sistema (`VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`) las pone Vercel; no las cargues.

Diferencias con el plan, para que no te sorprendan: (1) `CRON_SECRET` no estaba declarada en el código; W6 la sumó a
`entorno.ts` con su validación (≥ 16 caracteres) y su prueba. (2) `PEDERNAL_CLAVE_CERTIFICADOS` (cifrado de las claves de
ARCA y de sus tickets) la declara el cableado fiscal. Solo hace falta cuando se use la facturación (el módulo es «disponible»
desde 2026-11-04, pero no nace activo: lo activa la plataforma empresa por empresa): sin ella la web arranca y lo fiscal falla cerrado. Se genera con SU PROPIO comando (abajo), una por entorno, y **no
puede ser la de contexto** (ni tener sus mismos bytes): la composición la rechaza. (3) La cadena de `pedernal_captacion`
(`PEDERNAL_DB_CAPTACION`) la crea el comando con un nombre provisorio pero la aplicación todavía no la usa: no la cargues.

#### La clave de los certificados (`PEDERNAL_CLAVE_CERTIFICADOS`)

- **Decisión del dueño, 2026-11-04: se genera por el workflow de B.4 bis, sin copia.** Nadie la ve, así que no hay copia posible
  (ver «Si la perdés»). Si alguna vez se prefiere generarla a mano, con su propio comando, distinto del de la de contexto, y
  cargarla solo en Vercel (el entorno que corresponda) guardando la copia:
  `node -e "console.log('c1:' + require('node:crypto').randomBytes(32).toString('hex'))"` (formato `<kid>:<64 dígitos
hexadecimales>`; el `kid` es un texto corto de letras o números). Es un secreto: no lo pegues en ningún chat ni archivo.
- **No puede ser la de contexto.** `PEDERNAL_CLAVE_CONTEXTO` se instala en la base (`contexto_clave`): si la de los
  certificados fuera la misma, quien lea esa tabla descifraría las claves de ARCA y el cifrado en reposo no serviría. La
  composición rechaza una clave con los mismos bytes que la de contexto, y también una con muy pocos caracteres distintos
  (la misma exigencia que `CRON_SECRET`: 10), como `000…0`.
- **Todavía NO se puede rotar.** La composición pasa solo la clave activa, sin claves anteriores: cambiar el valor (o el
  `kid`) deja ilegibles los certificados y los tickets ya guardados, y hay que volver a cargarlos.
- **Si la perdés, perdés los certificados cargados.** No hay forma de recuperarlos sin la clave: si la generaste a mano,
  guardá una copia en tu gestor de secretos antes de cargar el primer certificado. Con el workflow no hay copia (decisión del
  dueño, 2026-11-04): si se borra de Vercel se repite el trámite del certificado. Rotarla (aceptar claves anteriores para descifrar) es una tarea
  pendiente.
- **El despacho inmediato (`after()`) espera el trabajo completo** (una autorización de ARCA puede tardar hasta 25 s, más
  el login de WSAA de hasta 20 s). Para que la plataforma no lo corte antes, la página que aloje las acciones de facturación
  tiene que declarar `maxDuration`. **Declarado** (2026-11-07): `emitir` y `anular` en 90 s (peor caso de un despacho: login de WSAA 20 s +
  último autorizado 15 s + autorizar 25 s + consulta de validación 15 s = 75 s, más 15 s de margen) y la ruta del PDF en 10 s; el cron
  sigue en 60. **Qué máximo admite el plan de Vercel NO se verificó**: si rechaza 90, hay que decidir con el dueño (bajar el tope deja de
  cubrir el peor caso). Las pantallas de configuración fiscal que también llaman a ARCA no lo declaran todavía. Para la prueba de homologación, mirá el registro si una emisión queda «pendiente».

#### Lo que NO debe existir (ni en Production ni en Preview)

Las cuatro primeras viñetas (`BETTER_AUTH_*`, `AUTH_*`, `DATABASE_URL*` y `POSTGRES_*`) hacen que la aplicación **no arranque**
(falla cerrado: lista de variables prohibidas y prefijo prohibido de `src/composicion/entorno.ts`). Las dos últimas (la cadena
del dueño y los roles que la web no recibe) **no las rechaza la web**: son regla de despliegue y el informe de «Cargar entorno»
las avisa por nombre. El comando de B.4 (y la casilla de roles) borra de Vercel las prohibidas y `PEDERNAL_DB_MIGRACIONES`;
**no** borra `PEDERNAL_DB_DUENO_DIRECTA`, `PEDERNAL_DB_PLATAFORMA` ni `PEDERNAL_DB_GRUPO` (el código solo las avisa,
`src/adaptadores/vercel/plan-de-variables.ts`): si aparecen, las sacás vos.

- `BETTER_AUTH_SECRET`, `BETTER_AUTH_SECRETS`, `BETTER_AUTH_URL`, `BETTER_AUTH_TRUSTED_ORIGINS`, `BETTER_AUTH_TELEMETRY`,
  `BETTER_AUTH_TELEMETRY_ENDPOINT`, `BETTER_AUTH_TELEMETRY_ID`
- `AUTH_SECRET`, `AUTH_URL`
- `DATABASE_URL`, `DATABASE_URL_UNPOOLED`
- todo lo que empiece con `POSTGRES_` (la integración de Neon con Vercel las inyecta: **no la instales**)
- la cadena del dueño de la base (`PEDERNAL_DB_MIGRACIONES` o `PEDERNAL_DB_DUENO_DIRECTA`): vive solo en GitHub y en tu terminal
- `PEDERNAL_DB_PLATAFORMA` y `PEDERNAL_DB_GRUPO`: la web no recibe esos roles

### B.6 Vercel: el proyecto

Proyecto `pedernal-erp` (equipo `alepozod`):

1. **Root Directory = `apps/web`** (el dueño lo confirma **antes** del merge a `main`: es lo que hace que Vercel lea
   `apps/web/vercel.json` y que `main` y las demás ramas, apagadas de verdad, no publiquen nada) y activado «Include source files outside of the Root Directory in the Build Step»
   (la función necesita `src/` y `migraciones/`, que viven afuera). Vercel lee `apps/web/vercel.json` desde ahí.
2. **Node.js Version = 24** (Settings → Build and Deployment).
3. **Región de funciones = `gru1`** (también la declara `vercel.json`).
4. **Deployment Protection**: «Vercel Authentication» (Standard) para los previews.
5. El comando de instalación lo fija `apps/web/vercel.json` (`cd ../.. && npm ci --ignore-scripts`, desde la raíz del
   repositorio): con Root Directory `apps/web` Vercel instalaba solo el workspace y la compilación fallaba con «Module not
   found» (primer despliegue, 2026-11-05). **No lo cargues a mano en el panel** (Install Command): el archivo lo pisa y el
   panel puede quedar en el predeterminado. El de compilación queda el predeterminado. Si esto dejara de funcionar, ver el plan B (sección D).
6. Las variables de B.5 cargadas. **Ninguna** de la lista «no debe existir».

### B.7 Dominios y DNS

En Vercel (Domains) y en el DNS de `pedernal.com.ar`:

| Host                         | Superficie           | Nota                                                     |
| ---------------------------- | -------------------- | -------------------------------------------------------- |
| `pedernal.com.ar`            | landing              | indexable en producción                                  |
| `www.pedernal.com.ar`        | —                    | redirección 308 a `pedernal.com.ar`                      |
| `app.pedernal.com.ar`        | app                  | nunca indexable; dirección de retorno de Google          |
| `app-prueba.pedernal.com.ar` | app (base `preview`) | dominio fijo de prueba para Google (no acepta comodines) |

`*.vercel.app` siempre muestra la página neutra. No agregues `carta.pedernal.com.ar` todavía (es de la etapa 2). **Además**,
cada host tiene que estar **registrado como dato** en la base de esa rama (sin eso, la puerta muestra la neutra aunque el DNS
esté bien): eso lo hace el caso de plataforma `agregarDominio` (sección E, pendiente).

### B.8 Google (inicio de sesión)

Un cliente OAuth para Production y otro para Preview. Dirección de retorno autorizada (la ruta por defecto de la
librería, **NO VERIFICADO** hasta probarlo con Google real): `https://app.pedernal.com.ar/api/auth/callback/google` en
Production y `https://app-prueba.pedernal.com.ar/api/auth/callback/google` en Preview.

### B.9 Un despliegue de prueba, sin encender el automático

Un push a `preview` publica un despliegue de _preview_ solo (es la única rama encendida); un push a `main` o a cualquier otra no
publica nada. Para una URL de prueba sin tocar `preview`, también se puede crear **a mano** un despliegue de _preview_ (no de producción) con la CLI de Vercel, desde la raíz del
repositorio: `npx vercel deploy` (usa el Root Directory del proyecto). **NO VERIFICADO**: es la forma esperada; si Vercel pide
otra cosa, el chequeo 1 de la sección C lo dirá. Después, la sección C.

### B.10 ÚLTIMO PASO: pedir la aprobación para encender el despliegue

> **No hagas este paso hasta que todos los chequeos de la sección C estén bien y la sección E esté resuelta.**
>
> Se le pide a quien mantiene el código que sume `main` a `git.deploymentEnabled` (con valor `true`) en `apps/web/vercel.json`, y a
> la vez `"main"` a la constante `RAMAS_CON_DESPLIEGUE_APROBADO_POR_EL_DUENO` en `test/arquitectura/vercel-json.test.ts` (si no,
> el CI no deja pasar el cambio). Ese cambio es **tuyo** de aprobar: sin tu visto bueno explícito, no se hace. Después, el primer push a `main`
> publica en producción.

### B.11 Verificación después de mergear el cambio que enciende solo `preview`

1. Tras el merge a `main`, entrá a Vercel → proyecto `pedernal-erp` → Deployments y comprobá que **NO aparezca un despliegue
   nuevo de `main`**. Si aparece, apagá el despliegue automático desde Settings (Git) y avisá antes de seguir: la regla
   `"**": false` no se está respetando.
2. Un push a `preview` sí debe crear un despliegue de _preview_.
3. Recomendado: proteger la rama `preview` en GitHub (regla de rama o conjunto de reglas) para que nadie la borre ni la
   reemplace. Es la única rama que publica: quien pueda empujar a `preview` publica en `app-prueba.pedernal.com.ar`.

---

## C. Lista de chequeo del primer despliegue (con `curl`, sin secretos en ningún lado)

`<URL>` es la del despliegue de prueba (B.9). Para los pedidos que llevan secreto, cargalo antes en la terminal **sin
mostrarlo** (por ejemplo `read -rs CRON_SECRET; export CRON_SECRET`) y no lo copies a ningún lado.

| #   | Qué se comprueba                                                                               | Cómo                                                                                                                                                                                                                                                                                                        | Resultado esperado                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Forma del repositorio**: Vercel instaló y compiló el workspace                               | El despliegue de B.9 termina en «Ready»; mirá el registro de la compilación                                                                                                                                                                                                                                 | Compila `apps/web` y la función incluye `src/`. Si falla: plan B (sección D)                                                                                                                                                                                                                                                                                                                                                                                                |
| 2   | **Node 24** y **región `gru1`**                                                                | En el despliegue (Functions / Settings), mirá la versión de Node y la región                                                                                                                                                                                                                                | Node 24 y `gru1`                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 3   | **Qué cabecera trae el host**                                                                  | `curl -sI -H 'Host: otro.com' <URL>/`                                                                                                                                                                                                                                                                       | 404 neutro, `x-robots-tag: noindex`, sin `set-cookie` ni `x-powered-by`. Anotá qué cabeceras de host reenviadas aparecen                                                                                                                                                                                                                                                                                                                                                    |
| 4   | **`x-pd-*` y el host reenviado no pisan `host`**                                               | `curl -sI -H 'x-pd-marca: x' -H 'X-Forwarded-Host: otra.com' <URL>/`                                                                                                                                                                                                                                        | La misma respuesta que sin esas cabeceras                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 5   | **HSTS**                                                                                       | `curl -sI https://<dominio>/`                                                                                                                                                                                                                                                                               | Trae `strict-transport-security` (la pone la aplicación; si Vercel agrega la suya, no se duplica con un valor distinto)                                                                                                                                                                                                                                                                                                                                                     |
| 6   | **Archivos y rutas sueltas**                                                                   | `/favicon.ico`, `/robots.txt`, `/api/auth/x` en un host sin registrar                                                                                                                                                                                                                                       | La misma neutra (404), nunca un archivo                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 7   | **Previews = página neutra**                                                                   | Abrí la URL `*.vercel.app` en el navegador                                                                                                                                                                                                                                                                  | La página neutra, sin ninguna marca                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 8   | **Salud**                                                                                      | `curl -si <URL>/api/salud` (funciona con cualquier host, también `*.vercel.app`)                                                                                                                                                                                                                            | 200 con `{"ok":true}` (o 503 con `{"ok":false}` si la base no responde); sin cookies y con `cache-control: private, no-store`                                                                                                                                                                                                                                                                                                                                               |
| 9   | **Cron sin secreto**                                                                           | `curl -si <URL>/api/trabajos/cron`                                                                                                                                                                                                                                                                          | **401**, sin cuerpo                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 10  | **Cron autorizado**                                                                            | `curl -si -H "Authorization: Bearer $CRON_SECRET" <URL>/api/trabajos/cron`                                                                                                                                                                                                                                  | **200** con cuentas (`despacho`, `barrido`). **NO VERIFICADO**: que _Vercel_ mande el secreto así cuando corre solo. Mirá el registro del primer cron (Vercel → Logs → Cron) y confirmá un 200, no un 401                                                                                                                                                                                                                                                                   |
| 11  | **Mantenimiento**                                                                              | Con la base sin la migración requerida (por ejemplo, el despliegue antes de aplicar una migración nueva): abrí `/`                                                                                                                                                                                          | «En mantenimiento» (503) con una referencia `PD-XXXX-XXXX`; la referencia aparece en el registro del servidor. Apenas migrás, vuelve sola                                                                                                                                                                                                                                                                                                                                   |
| 12  | **La salud y el cron siguen en mantenimiento**                                                 | Con la base atrasada: `/api/salud` y el cron                                                                                                                                                                                                                                                                | Responden igual que siempre (no quedan atrás del mantenimiento)                                                                                                                                                                                                                                                                                                                                                                                                             |
| 13  | **Ningún otro `/api/**` se abrió\*\*                                                           | `curl -si -H 'Host: otro.com' <URL>/api/otra` y `<URL>/api/trabajos/cron/x`                                                                                                                                                                                                                                 | 404 neutro                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 14  | **La IP de confianza llega y no se deja falsificar** (`x-vercel-forwarded-for`, NO VERIFICADO) | Pedí el inicio de sesión de dos maneras y mirá el registro de la función (Vercel → Logs): (a) normal, `curl -si -X POST -H 'content-type: application/json' -d '{"provider":"google","callbackURL":"/"}' <URL>/api/auth/sign-in/social`; (b) igual pero con `-H 'x-vercel-forwarded-for: 1.1.1.1, 2.2.2.2'` | En (a) y en (b) **no** aparece el aviso «falling back to a single shared per-path bucket». Si aparece en (a), el encabezado no llega; si aparece en (b), Vercel **no** lo pisa y un cliente lo falsifica. En cualquiera de los dos casos NO se enciende: se pasa a `x-real-ip` o `x-forwarded-for` (Vercel documenta que los pisa) cambiando `ENCABEZADO_DE_IP`. Nunca se registra ni se copia el valor de la IP; solo se anota si el encabezado llegó y con un único valor |
| 15  | **Ingreso con Google sin JavaScript** (`form-action 'self'`, NO VERIFICADO)                    | En Chrome con JavaScript desactivado (Configuración → Privacidad y seguridad → Configuración de sitios → JavaScript → No permitir), tocá «Ingresar con Google» en el despliegue de prueba                                                                                                                   | Te lleva a `accounts.google.com`. Si Chrome lo bloquea por la política `form-action 'self'` (consola: «Refused to send form data»), se anota y se ajusta la política en un cambio aparte; con JavaScript el ingreso anda igual                                                                                                                                                                                                                                              |

### Las pruebas de humo, en un solo comando (`npm run humo`)

Repite solo de lectura (solo pedidos GET; nada se escribe, nada se despliega) las comprobaciones 3, 4, 6, 7, 8, 9 y 13 de arriba, más lo que se pueda
ver sin sesión de «no se mezclan las empresas» (los encabezados `x-pd-*` forjados no cambian nada, una ruta interna `/s/…` pedida desde afuera es la
neutra, sin sesión no se entra a lo privado), «solo se sirve lo activo» (una carta activa sí, un host retirado cae a la neutra) y «nunca En
mantenimiento». Cada chequeo sale `PASA`, `FALLA` u `OMITIDO` (con el motivo); **un chequeo que no se pudo hacer nunca sale como pasa**.
Código de salida: 0 sin fallas, 1 si algo falla, 2 si falta la variable obligatoria.

Las direcciones y la cadena se cargan en la terminal, **sin escribirlas en ningún archivo del repositorio** (los valores no se imprimen):

| Variable                                                    | Para qué                                                                                                                |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `PEDERNAL_HUMO_URL_TECNICA`                                 | **Obligatoria.** La dirección `*.vercel.app` del despliegue (https; `http://localhost` solo para pruebas locales)       |
| `PEDERNAL_HUMO_URL_APP`                                     | La dirección de la aplicación (host de la superficie APP). Sin ella se omiten H0-04, H1-02 y H1-03                      |
| `PEDERNAL_HUMO_URL_CARTA` y `PEDERNAL_HUMO_CODIGO_DE_CARTA` | Una carta ACTIVA conocida y su código. Sin ellas se omiten H12-01 y H12-02                                              |
| `PEDERNAL_HUMO_URL_RETIRADA`                                | Un host retirado o sin registrar. Sin ella se omite H12-03                                                              |
| `PEDERNAL_HUMO_DB_LECTURA`                                  | Cadena de **solo lectura** de la base compartida, con el rol público. Sin ella, el aislamiento del hotel es paso manual |

**Aislamiento del hotel (HDN-01).** Los dominios que terminan en `hotelesdelneuquen.com.ar` no tienen que figurar en la base compartida. Con la
cadena de lectura el comando los cuenta (una transacción `READ ONLY`, siempre con `ROLLBACK`) y tiene que dar 0. **Límite:** con el rol público solo se
ven los dominios **ACTIVOS** (los que la web serviría); los pendientes, verificados o retirados no. Para verlos todos, el paso manual, como dueño, en
el SQL Editor de Neon sobre la base compartida: `SELECT count(*) FROM dominio WHERE host LIKE '%hotelesdelneuquen.com.ar';` (tiene que dar 0).

---

## D. Plan B si Vercel no entiende el workspace

El chequeo 1 se resuelve con `installCommand` desde la raíz (B.6 punto 5). Este plan B queda solo como alternativa si eso dejara de
funcionar: si el chequeo 1 falla porque Vercel no instala desde la raíz o no resuelve `src/` fuera de `apps/web` (plan B del plan,
§5.1): sin Root Directory propio. En Vercel, Root Directory = `.` (la raíz); `vercel.json` vuelve a la raíz **y** el comando de
compilación pasa a `next build apps/web` (con `installCommand` el predeterminado). Es un cambio chico de `vercel.json` y de la
prueba `vercel-json.test.ts` (que hoy exige el archivo en `apps/web`). **NO se hizo por adelantado** porque no se pudo probar
sin Vercel y no se inventa lo que no se verifica.

---

## E. Alta de la primera empresa (runbook, §6.3) y qué falta

Orden, cuando todo lo anterior ande:

1. Rama `production` con las migraciones aplicadas por `migrar.yml`, la clave de contexto instalada y `LOGIN` en los roles (B.3–B.4).
2. `crear-primer-admin` con tu email (no puede ser miembro de ninguna empresa).
3. `ejecutar-caso-de-plataforma`: crear el plan por defecto y publicarlo; confirmar la versión 1 de la marca Pedernal; registrar
   `pedernal.com.ar` (landing) y `app.pedernal.com.ar` (app, canónico).
4. Abrir `https://app.pedernal.com.ar`: tiene que mostrar el ingreso con la marca, y un host inventado la página neutra.
5. `altaDeEmpresa` con los datos del cliente → sale el mail al gerente; `activarModuloDeEmpresa` con `facturacion` (el plan de la empresa tiene que incluirla, si no da `MODULO_FUERA_DEL_PLAN`).
6. El gerente sigue el camino de la §1.3 del plan.

Esos scripts se corren en **tu computadora**, no en un workflow de GitHub: los datos del cliente (CUIT, razón social, email)
no tienen que quedar en el registro de una ejecución.

_Excepción para la empresa de PRUEBAS en Preview (2026-11-05, pedido del dueño que no usa terminal)_: el workflow manual
`preparar-empresa-de-pruebas.yml` corre estos pasos sin que los datos pasen por el formulario: salen de un secreto del Environment
`preview` (`PEDERNAL_PREPARAR_PREVIEW`) y se tapan en el registro. Le da login al rol de plataforma solo durante la corrida y lo cierra siempre. Está en borrador: ver su PR.

**Secretos del Environment `preview`** para ese workflow: `PEDERNAL_DB_DUENO_DIRECTA`, `PEDERNAL_SECRETO_INVITACIONES` (hexadecimal, 64 o más dígitos) y
`CRON_SECRET` (24 o más caracteres) —los dos últimos con el MISMO valor que en Vercel Preview, fijados por el dueño, y después un Redeploy de
preview— y `PEDERNAL_PREPARAR_PREVIEW`, un JSON en UNA línea. Además, **una variable** (no un secreto) del mismo Environment: `PEDERNAL_HOSTS_PROTEGIDOS`, los hosts de la consola, la aplicación y la landing de Preview separados por comas y sin `https://` (los mismos que tienen esos proyectos); sin ella el chequeo previo del workflow se corta y nada se prepara, porque agregar el dominio de la empresa falla cerrado. Plantilla con valores FICTICIOS (`adminEmail` y `emailGerente` tienen que ser
DISTINTOS: el administrador de plataforma no puede ser miembro de ninguna empresa; `vigenteDesde` es un instante FUTURO de 5 a 8 minutos desde la
corrida —la confirmación de la marca no admite una fecha pasada y el alta exige la marca ya vigente, así que el flujo espera a que llegue— y
`verificadoEn`, uno pasado; si el Environment tarda en aprobarse y `vigenteDesde` queda en el pasado, el flujo cierra bien el login y rechaza: se edita el JSON y se repite):

```json
{
  "adminEmail": "admin.ficticio@ejemplo.test",
  "vigenteDesde": "2026-11-06T12:00:00-03:00",
  "marca": { "codigo": "marca-ficticia", "nombreVisible": "Marca Ficticia" },
  "plan": {
    "codigo": "plan-ficticio",
    "nombreComercial": "Plan Ficticio",
    "modulos": ["administracion", "facturacion"],
    "perillas": { "empresas_por_tenant": { "tipo": "LIMITE", "limite": 1 } }
  },
  "dominio": {
    "host": "app-prueba.pedernal.com.ar",
    "titular": "OPERADOR",
    "verificadoEn": "2026-11-05T09:00:00-03:00"
  },
  "empresa": {
    "nombreDeTenant": "Cliente Ficticio",
    "cuit": "20123456786",
    "razonSocial": "Empresa Ficticia SRL",
    "zonaHoraria": "America/Argentina/Buenos_Aires",
    "moneda": "ARS",
    "emailGerente": "gerente.ficticio@ejemplo.test"
  }
}
```

**Estado hoy (honesto, 2026-10-22; el último párrafo se actualizó el 2026-11-04):** los scripts del paso 2 y 3 **existen** y se corren con
`npm run plataforma:primer-admin` y `npm run plataforma:caso` (con `node --import ./scripts/cargador-de-ts.mjs`; no hace
falta `tsx`). Los casos de uso de marca, plan y alta de empresa (M5/M6) están en `main`, y la resolución de hosts ya lee la
base. Lo que **sigue sin poder ejecutarse** es todo lo que depende de tus pasos de la sección B (rama `preview`, migraciones
aplicadas por `migrar.yml`, variables y dominios) y la activación del módulo `facturacion` en la empresa (paso 5). Al 2026-11-04 el backend fiscal **sí está cableado a la web**
(rutas `/s/app/facturacion/*` y `/s/app/configuracion-fiscal/*` en el `build:web`), pero el cableado nunca se probó contra
ARCA ni contra una base real: **NO VERIFICADO** hasta la prueba de homologación.

---

## F. Marcha atrás

- **Código**: _Instant Rollback_ de Vercel al despliegue anterior (qué tan atrás deja volver el plan Hobby: **NO VERIFICADO**).
  Como las migraciones son «expandir y contraer», volver el código no obliga a tocar la base.
- **Base**: hacia adelante (una migración nueva que corrige). En una emergencia, la rama de respaldo `antes-de-<NNNN>` de Neon.
  Las reversiones de `migraciones/reversiones/` las aplicás solo vos, con aprobación, y nunca sobre datos de clientes sin
  respaldo.
- **Un dominio**: quitar el registro de dominio como dato (la página neutra en menos de 60 s) antes que tocar el DNS.

---

## G. Lo que no se pudo verificar sin Vercel

1. Que Vercel instale y compile el workspace con Root Directory `apps/web` (chequeo 1): la rama `preview` compiló el 2026-11-05 con el
   `installCommand` cargado a mano en el panel; falta confirmar el mismo resultado leyéndolo desde `vercel.json` (plan B en la sección D).
2. Que el despliegue de prueba de B.9 se pueda crear con la CLI sin depender del automático (que solo cubre la rama `preview`).
3. La versión de Node por defecto, y que `regions` en `vercel.json` valga en el plan Hobby (chequeo 2).
4. **Verificación obligatoria del primer despliegue (no es un supuesto):** que Vercel acepte las **dos entradas de `crons` con el mismo path** (la búsqueda sobre su documentación «Managing Cron Jobs» dice que sí, pero la página no se pudo abrir al decidirlo, 25/11/2026): mirá en el panel (Settings → Cron Jobs) que figuren las dos y que el despliegue no falle por eso; si no las acepta, no se inventa otra variante: se vuelve al dueño con las opciones (por ejemplo, una ruta hermana o un parámetro que el handler tolere). Además: que Vercel mande `Authorization: Bearer <CRON_SECRET>` a la ruta del cron (chequeo 10) y que el plan elegido acepte los dos crons (`*/15 10-16 * * *` y `0 0,2,4,6,8,17,19,21,23 * * *`, el mismo path dos veces; exigen plan Pro de Vercel para el primer cliente; los previews no ejecutan crons).
5. Que `maxDuration = 60` de la ruta del cron entre en el límite del plan (si Vercel lo rechaza, se baja).
6. Que Vercel no deje falsificar `host` ni `X-Forwarded-Host` (chequeos 3 y 4).
7. Que los Environments de GitHub con revisores obligatorios funcionen en este repositorio (B.1) y que la API de Neon cree la
   rama de respaldo con la llamada del workflow (se ve en la primera corrida real de `produccion`).
8. La dirección de retorno de Google (B.8).
9. Que `x-vercel-forwarded-for` llegue con un único valor y que Vercel lo pise cuando el cliente manda uno (chequeo 14). Si
   no, la clave del límite de intentos de ingreso es una sola para todos y un poco de tráfico bloquea a todos: no se
   enciende el despliegue hasta resolverlo (plan: `x-real-ip` o `x-forwarded-for`).
10. Que el ingreso con Google sin JavaScript no lo bloquee Chrome por `form-action 'self'` (chequeo 15).
11. El `maxDuration` de la página que aloje las acciones de facturación (el despacho con `after()` espera hasta que ARCA
    responda: autorizar tiene un tiempo límite de 25 s, WSAA de 20 s y WSFE de 15 s). Ya está declarado: 90 s en emitir y anular, 10 s
    en el PDF (sección B.5). Verificar en el primer despliegue que el plan de Vercel admite 90; si no, el despliegue lo rechaza y hay que
    decidir con el dueño.
12. Que el Root Directory `apps/web` y «Include source files outside of the Root Directory» alcancen para `src/` y `migraciones/`
    (ya en G.1): la compilación sin secretos en un clon limpio sí se verificó (`npm ci` y `npm run build:web`, 2026-11-04);
    lo de Vercel no.

---

## H. Instalación dedicada de un cliente (base propia)

Decisión del dueño, 25/11/2026: tener la base de datos propia es un **extra de plan** («Extra de plan sobre bd»); los clientes lo piden para «tener sus datos en su propia BD». La base compartida sigue siendo el estándar. Diseño y alternativas: `base-por-cliente-opciones.md` (repositorio de documentos). Esta sección es el camino **mínimo y manual**: una instalación aparte, operada por vos. No hay alta automática.

**Estado:** el mecanismo está en `migrar.yml` (ambiente `cliente-<codigo>`, frase `MIGRAR CLIENTE-<CODIGO>`, respaldo obligatorio) y en `cargar-entorno.yml` (frase `CARGAR CLIENTE-<CODIGO>`, proyecto de Vercel del cliente). La lista de clientes (`cliente-hdn`, Hoteles del Neuquén: proyecto de Neon «Hoteles del Neuquen», proyecto de Vercel `pedernal-hdn` sin conectar a Git) es la misma en los dos y en `PROYECTOS_DE_VERCEL_DE_CLIENTES`; una prueba falla si difieren. No es el proyecto viejo `stockhneuquen`, que hoy sirve `app.hotelesdelneuquen.com.ar` y `carta.hotelesdelneuquen.com.ar` (verificado en Vercel, lectura, 25/11/2026).

### H.1 Neon (la organización `Pedernal`, un proyecto por cliente y una clave por proyecto)

1. Los proyectos de clientes se crean **en la organización `Pedernal`** (la de la producción nueva), **por vos en la consola, nunca por una sesión**. No hace falta una organización aparte: lo que separa a un cliente de otro, y de la producción, es la **clave limitada a un proyecto**.
2. Un proyecto por cliente, en la misma región de hoy (`aws-sa-east-1`, São Paulo) y Postgres 18.
3. Dejá la rama predeterminada con el nombre `production` y protegela: `migrar.yml` busca la rama de respaldo por ese nombre (`select(.name == "production")`) y no cambia.
4. Creá, como administrador de la organización, **una clave de API limitada a ESE proyecto** («project-scoped»; solo un administrador de la organización las crea). Una por proyecto: la de producción no alcanza a los clientes y la de un cliente no alcanza a producción ni a otro cliente. Anotá el identificador del proyecto.
   - **Qué puede la clave de un proyecto** (documentación pública de Neon, leída el 25/11/2026 por buscador; confirmalo en la consola): acceso de editor sobre ese proyecto, es decir leer y modificar lo que hay adentro (ramas, bases, roles).
   - **Qué no puede:** borrar el proyecto, crear otros proyectos, crear otras claves ni ver otros proyectos.
   - **Lo que sí puede y conviene tener presente:** como editor, una clave de proyecto **sí puede borrar o resetear una rama de ese proyecto**. Lo que impide que `migrar.yml` lo haga no es la clave sino el workflow (solo lista y crea ramas) y la prueba `workflows-y-neon.test.ts`.
5. Copiá la cadena **DIRECTA** del dueño de la base (apagá «Connection pooling»).
6. **Costo:** la organización `Pedernal` está hoy en el plan gratuito; un cliente con base propia probablemente exija un plan pago (precio del extra: pregunta ya registrada, ver `base-por-cliente-opciones.md`, pregunta 2).

### H.2 GitHub: un Environment por cliente

`Settings → Environments → New environment`: `cliente-<codigo>` (minúsculas, números y guiones, 3 a 30 caracteres). Revisor obligatorio: vos. «Deployment branches»: solo `main`. Secretos:

- `PEDERNAL_DB_DUENO_DIRECTA` (la cadena directa del cliente), `NEON_API_KEY` y `NEON_PROJECT_ID` (**obligatorios**: sin respaldo no se migra) y `PEDERNAL_VERCEL_TOKEN` (para cargar las variables en SU proyecto de Vercel).
- `PEDERNAL_CLAVE_CONTEXTO`: **no se carga a mano ni en este Environment ni en Vercel.** `Cargar entorno` (H.4, paso 2) la genera al azar, **propia del cliente** (distinta de la de producción y de preview, así un contexto firmado para un cliente lo rechaza la base de otro), la instala primero en la base del cliente (con `PEDERNAL_DB_DUENO_DIRECTA` de este Environment) y recién después la carga en su proyecto de Vercel como sensible; no muestra el valor y no se puede volver a leer. Si la dejás también como secreto del Environment, `migrar.yml` intentaría instalar ese valor con el mismo `kid 1` y fallaría: borrala (ver B.4 bis).

- **Variables** (no secretas) del Environment, **a mano, una vez**: `PEDERNAL_HOST_DE_LA_BASE` (el host exacto de la base de este cliente, el de `PEDERNAL_DB_DUENO_DIRECTA` sin usuario ni clave; **candado**: el alta y el despliegue no usan esa cadena si su host no coincide, para que una cadena pegada por error de otro cliente o de producción no reciba nada) y `PEDERNAL_HOSTS_PROTEGIDOS` (H.10).

Un Environment que no existe en GitHub **no es seguro de nombrar**: GitHub lo crea vacío y sin revisor al primer uso. Por eso el ambiente solo se puede elegir si está en la lista de `migrar.yml`, y se suma **después** de crear el Environment con su revisor.

### H.3 Sumar al cliente a la lista (un PR chico)

Se suman cuatro cosas, y nada más: en `.github/workflows/migrar.yml` la opción `- cliente-<codigo>` y el caso `cliente-<codigo>) esperado="MIGRAR CLIENTE-<CODIGO>"; con_respaldo=true ;;`; en `.github/workflows/cargar-entorno.yml` la opción y el caso `cliente-<codigo>) esperado="CARGAR CLIENTE-<CODIGO>"; destino="cliente-<codigo>" ;;`; y en `src/adaptadores/vercel/plan-de-variables.ts` la línea `"cliente-<codigo>": "prj_…"` de `PROYECTOS_DE_VERCEL_DE_CLIENTES` (el id del proyecto de Vercel del cliente; no es un secreto). Las pruebas se actualizan a propósito y fallan si una de las tres listas no coincide con las otras, si falta un caso o su frase, si el respaldo no es obligatorio, o si el id es el de `pedernal-erp`, el de la consola o el de otro cliente.

### H.4 Migrar, roles y primer administrador

1. `Actions → Migrar` con el ambiente del cliente: `ver`, y después `aplicar` con la frase. Se crea primero la rama de respaldo `antes-de-<NNNN>`; si no se puede, no se migra.
2. Roles de la base y variables: `Actions → Cargar entorno` con el ambiente del cliente (frase `CARGAR CLIENTE-<CODIGO>`), **con la casilla «dar LOGIN a los roles» tildada**: las cuatro cadenas de roles (`PEDERNAL_DB_APP`, `PEDERNAL_DB_TRABAJOS`, `PEDERNAL_DB_PUBLICO` y `PEDERNAL_DB_AUTENTICACION`) solo las carga esa casilla, y **sin ellas la web responde 503 en `/api/salud`** (en los registros: «pieza esquema: PEDERNAL_DB_APP falta»). Va **antes** del despliegue (H.5). Las variables van al proyecto de Vercel **del cliente**, siempre en su destino `production`, y **nunca** a `pedernal-erp`: el proyecto sale de la lista de H.3 y un código que no está en ella falla antes de tocar nada.
3. Primer administrador y alta de la primera empresa: `Actions → Alta de un cliente` (`alta-de-cliente.yml`; frase `ALTA CLIENTE-<CODIGO>`; detalle en H.10). Ya no se hace desde tu terminal ni se abre el login del rol de plataforma a mano: el workflow lo abre con una clave al azar que vive solo en el runner (vence a los 30 minutos) y lo cierra siempre al terminar.
4. Cliente de Google y DNS: B.8 y B.7, a mano, con los hosts del cliente.

### H.5 Despliegue de su instalación

El proyecto de Vercel del cliente **no se conecta a Git**. Se despliega con `Actions → Desplegar un cliente` (`desplegar-cliente.yml`, superficie `web`; frase `DESPLEGAR CLIENTE-<CODIGO>`, con tu aprobación en el Environment del cliente), **sin esperar al primer despliegue general**: el hotel va primero y aprobás cada corrida (un despliegue general a preview sigue siendo recomendable en paralelo, no bloquea). Motivo de no conectarlo: `apps/web/vercel.json` lo leen todos los proyectos con esa carpeta raíz y enciende el despliegue automático de la rama `preview`; un proyecto de cliente conectado desplegaría esa rama. **Cuesta revertir poco:** conectarlo a Git es un cambio en Vercel más una rama agregada a `RAMAS_CON_DESPLIEGUE_APROBADO_POR_EL_DUENO` de `test/arquitectura/vercel-json.test.ts`.

Qué hace el workflow, en orden: exige la rama `main` y la frase; exige el candado de host (H.2); exige que la base del cliente esté al día (solo pasa con el texto «la base está al día»; cualquier otra salida corta: primero `Migrar`); comparte el grupo de concurrencia `migrar-<ambiente>`, así que nunca corre a la vez que una migración o el alta; pregunta a Vercel por el proyecto del cliente (sale de la lista cerrada, nunca de una entrada) y toma su cuenta; sube el código de ese commit con la CLI de Vercel (versión fija) **a producción** de ese proyecto; y consulta `/api/salud` de la dirección técnica del despliegue, con reintentos. `pedernal-hdn` tiene la protección SSO de Vercel activa (todos los despliegues salvo los dominios propios; leído en Vercel el 27/11/2026), así que la dirección técnica da 401 y la corrida termina en rojo con «NO VERIFICADO» (lo que Vercel contesta es un 401 o un 302 hacia su ingreso: es la protección, no el despliegue). **Hoy el verificador solo reconoce 401/403 como «protegido»; un 302 lo cuenta como error tras 12 intentos**, así que con la web sana pero protegida igual termina en rojo. Es un fallo conocido del verificador, no del despliegue. No es un OK ni un fallo del despliegue. **Decisión del dueño (27/11/2026): no se crea ningún bypass**; el despliegue se verifica por su estado en Vercel y por la dirección pública después del cambio de DNS (H.9). Una base sin empresa ni dominios muestra la marca neutra: es lo esperado antes del alta. Las variables no se cargan acá (las carga `cargar-entorno`, H.4 paso 2, y H.7); si una cambió después de un despliegue, se vuelve a desplegar. El paso de la CLI corre con `NPM_CONFIG_IGNORE_SCRIPTS=true` (no corre scripts de instalación de las dependencias de la CLI); **no verificado** que la CLI funcione así: si falla, el registro lo dice y se quita esa variable a propósito. El token de Vercel del Environment conviene con **vencimiento corto**. **No verificado en esta sesión** (no hay acceso a Vercel): que la CLI, con `VERCEL_ORG_ID` y `VERCEL_PROJECT_ID` en el entorno, suba el repositorio completo y respete la carpeta raíz `apps/web` del proyecto, y que el token tenga alcance al proyecto. La primera corrida lo confirma; si falla, el registro lo dice y no deja nada a medias (un despliegue que no termina no cambia lo que se sirve).

### H.6 Lo que este camino NO resuelve

- Cada versión nueva se migra y se despliega **dos veces**, a mano: una por instalación.
- El respaldo diario externo no existe todavía (ni para producción): lo único es la rama de respaldo antes de migrar.
- El cron de trabajos corre en cada proyecto con su propio calendario y, mientras corre, mantiene despierta la base del cliente: eso se paga por hora de cómputo (el costo de la base sube cuanto más seguido corra; ver `base-por-cliente-opciones.md`, §4, con cifras de la documentación pública a confirmar). La frecuencia vigente de la web está en `apps/web/vercel.json`.
- Planes, marcas y empresas se cargan a mano en la base del cliente.
- Límite conocido: el token de Vercel de un Environment de cliente lo emitís vos con el alcance que Vercel permita (**NO VERIFICADO**: si es del equipo entero, también podría escribir en `pedernal-erp`). Lo que lo impide es el código: el comando solo escribe en el proyecto de la lista. Si Vercel permite un token limitado a un proyecto, usá ese.
- Salida del cliente: se le entrega un volcado **verificado**, se le dan 30 días de gracia con sus datos ya entregados, y el borrado del proyecto de Neon lo hacés **solo vos**, en la consola.

### H.7 Variables que cargás a mano en `pedernal-hdn` (nombres, nunca valores)

`cargar-entorno` genera `PEDERNAL_CLAVE_CONTEXTO` (y la instala en la base) y, con la casilla «dar LOGIN a los roles» tildada, las cuatro cadenas de roles (`PEDERNAL_DB_APP`, `_TRABAJOS`, `_PUBLICO`, `_AUTENTICACION`); sin la casilla la web no arranca (503), `PEDERNAL_SECRETO_INVITACIONES`, `PEDERNAL_AUTH_SECRETO_EMPRESA`, `CRON_SECRET` y `PEDERNAL_CLAVE_CERTIFICADOS`, y `--preparar-roles` las cadenas de los roles. El resto lo ponés vos, en el proyecto de Vercel `pedernal-hdn`, como sensibles:

| Nombre                      | Para qué                                                                                                                                               | Quién la pone |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| `GOOGLE_CLIENT_ID`          | Ingreso con Google. **Un cliente de Google propio de hdn**, con la dirección de retorno de `app.hotelesdelneuquen.com.ar` (Google no acepta comodines) | Vos           |
| `GOOGLE_CLIENT_SECRET`      | Ídem                                                                                                                                                   | Vos           |
| `PEDERNAL_RESEND_API_KEY`   | Mandar mails (Resend)                                                                                                                                  | Vos           |
| `PEDERNAL_CORREO_REMITENTE` | Remitente de los mails                                                                                                                                 | Vos           |
| `PEDERNAL_URL_BASE`         | Origen de los enlaces del mail (el host de la app de hdn)                                                                                              | Vos           |
| `PEDERNAL_NOMBRE_DE_MARCA`  | Nombre que firma el mail                                                                                                                               | Vos           |

### H.8 Los hosts de hdn viven SOLO en su base

`app.hotelesdelneuquen.com.ar` y `carta.hotelesdelneuquen.com.ar` se registran (casos de plataforma `agregarDominio`, con la marca y el plan de hdn) **únicamente en la base de hdn**. En la base compartida no se registran nunca: si figuraran ahí, el resolutor de la web compartida los serviría con la marca equivocada. Verificación, con el SQL Editor de Neon en la base compartida (rama `production` del proyecto `Pedernal`): `SELECT count(*) FROM dominio WHERE host LIKE '%hotelesdelneuquen.com.ar';` tiene que dar `0`. **No hay una prueba automática de esto** (los dominios son datos, no código): una guarda en `agregarDominio` con una lista cerrada de hosts reservados sería un cambio de producto aparte.

### H.9 DNS y el proyecto viejo `stockhneuquen`

Los dos hosts hoy los sirve el proyecto viejo `stockhneuquen` (verificado en Vercel, lectura, 25/11/2026); `pedernal-hdn` (`prj_7FCPV72lnTupGoEB6gDka1ZQIfOg`, sin Git) es el proyecto nuevo de Pedernal para el hotel. Pasarlos a `pedernal-hdn` es un paso **manual tuyo, después de desplegar y verificar la instalación de hdn por su dirección de Vercel (H.5) y antes del alta (H.10)**; el sistema viejo no está en uso (dueño, 27/11/2026): se agregan en `pedernal-hdn` (nunca en `pedernal-erp`), se cambia el DNS, y recién después se quitan del proyecto viejo. No se toca el proyecto `stockhneuquen` desde este repositorio.

### H.10 Alta de un cliente (`alta-de-cliente.yml`)

**Orden para el hotel (dueño, 27/11/2026: el sistema viejo no está en uso):** `Migrar` → `Cargar entorno` → tus variables a mano (H.7) → `Desplegar un cliente`, superficie `web` (H.5; una base sin empresa ni dominios muestra la marca neutra y `/api/salud` responde) → cambio de DNS de `app.` y `carta.` juntos (H.9, manual tuyo) → **recién ahí** el alta. El alta registra los dominios y manda la invitación al gerente con enlaces a `https://app.hotelesdelneuquen.com.ar`, así que con el proyecto ya desplegado y el DNS apuntando la invitación abre. El mail sale por Resend (`send.hotelesdelneuquen.com.ar`) cuando el cron del proyecto despacha la cola.

**Antes de correrlo.** (1) La base del cliente migrada (`Migrar`, H.4 paso 1) y las variables cargadas (`Cargar entorno`, H.4 paso 2). (2) En el Environment `cliente-<codigo>`: los secretos de H.2 (**sin** `PEDERNAL_CLAVE_CONTEXTO`: el alta lee de la base la clave vigente que instaló `Cargar entorno`, con la cadena del dueño, la tapa y firma con ella; en GitHub no hay copia) y `PEDERNAL_VERCEL_TOKEN`, el secreto **`PEDERNAL_ALTA_DE_CLIENTE`** (los datos del alta, un JSON en una línea; **nunca en el repositorio ni en un chat**) y las variables `PEDERNAL_HOST_DE_LA_BASE` (candado, H.2) y `PEDERNAL_HOSTS_PROTEGIDOS` (los hosts de los proyectos de la plataforma, separados por comas y sin `https://`). (3) **Orden con el modelo libro de la vidriera:** el plan enciende la perilla `vidriera_modelo_libro`, que declara el PR del libro (Compras 4). El PR del libro (#660) ya está en `main`; el plan lo deja **encendido** junto con `vidriera_por_qr` (que requiere) y deja apagada `facturar_antes_de_cobrar`. Después ajustás desde el editor de planes de la consola (nueva versión).

**Qué va en el secreto y qué no.** El secreto `PEDERNAL_ALTA_DE_CLIENTE` (un JSON en una línea) trae **solo lo personal**: `adminEmail`, `emailGerente`, `cuit`, `razonSocial` y `nombreDeTenant`. Todo lo demás de hdn (marca «Hoteles del Neuquén», plan y perillas, módulos, los dos dominios, zona horaria y moneda) está en el archivo versionado `scripts/clientes/hdn.json`, sin secretos: se cambia con un PR, no a mano. Lo que depende del momento lo calcula el flujo: `vigenteDesde` es la hora de la corrida + 6 minutos (la corrida espera ese tiempo antes de crear la empresa) y `verificadoEn` de cada dominio es el instante de la corrida. Cualquier campo que sobre o falte, en el secreto o en el archivo (el archivo no puede traer lo personal ni esos dos), corta la corrida **antes de abrir nada**, nombrando solo el campo.

- **Dos cuentas distintas:** `adminEmail` (administrador de plataforma, que no puede ser miembro de ninguna empresa) y `empresa.emailGerente` (gerente del hotel, que recibe la invitación). El mismo correo en los dos se rechaza.
- **Dominios de hdn:** `app.hotelesdelneuquen.com.ar` (superficie `APP`, el canónico) y `carta.hotelesdelneuquen.com.ar` (superficie `CARTA`), ambos con titular `OPERADOR`; se registran solo en la base del cliente (H.8). El flujo pone `verificadoEn` con el instante de la corrida (es la afirmación de que el DNS ya lo controlás: el orden exige el DNS cortado antes del alta) (el flujo **no** comprueba el DNS: una regla de arquitectura reserva la resolución de nombres al traedor de imágenes; el orden del hotel es lo que garantiza que el DNS ya apunta).
- **Módulos:** si el paquete no trae `plan.modulos`, son **todos los del catálogo con estado «disponible»** al momento de correr el alta (hoy 14: administración, facturación, catálogo, vidriera, stock, caja, cierre, ventas, comandas, salón, clientes, compras, cuenta corriente, producción; la lista sale del código, así que lo que se sume a `main` antes de correrlo entra solo). Se activan en el orden que piden sus requisitos.
- **Perillas del plan de hdn:** `vidriera_por_qr` y `vidriera_modelo_libro` **encendidas** y `facturar_antes_de_cobrar` **apagada**. Van explícitas en `plan.perillas`.
- **Secreto de invitaciones:** el flujo lo genera en el runner y lo escribe en `pedernal-hdn`, solo si la empresa todavía no existe (es el valor con el que se firma la invitación del gerente y con el que la web la valida: tiene que ser el mismo). Como el despliegue va antes del alta, `pedernal-hdn` ya está desplegado: hay que **volver a desplegarlo** después del alta (H.5) para que la web tome el valor nuevo (hasta entonces, la invitación no valida).
- **El alta no toma snapshot:** vale solo en una base recién migrada y **sin datos reales**. «Ya hay alta» = cualquier empresa no cancelada en esa base (una base por cliente), no el CUIT del paquete: con una empresa viva el secreto de invitaciones no se toca aunque el CUIT cambie.
- **Las primeras corridas del despliegue pueden terminar en rojo «NO VERIFICADO»** por la protección de despliegues de Vercel (la dirección técnica da 401); no es un fallo del despliegue (ya está servido). Se mira por la dirección pública tras el DNS (H.9) y por el estado del despliegue en Vercel.
- **Si falla a medias:** repetirlo es seguro. Lo ya hecho se reconoce por su clave de idempotencia y no se duplica; los dos pasos que llevan un instante (confirmar la marca y verificar los dominios) los rechaza la clave de idempotencia por tener otro instante, y el flujo los toma como «ya hecho en una corrida anterior» y sigue. Si el motivo era un dato mal escrito, corregís el secreto **antes de que se haya creado la empresa**; con la empresa ya creada, cambiar los datos se rechaza (`CLAVE_REUTILIZADA`) y no cambia nada.
- **Después del alta, cambiar el plan, los módulos o la marca NO pasa por este flujo** (datos distintos con la misma clave se rechazan). Eso es un cambio de plataforma aparte.
- **Riesgos conocidos:** si el runner muere con el login del rol de plataforma abierto, vence solo a los 30 minutos y el paso de cierre corre siempre; la marca rige 6 minutos después de la corrida (la hora la calcula el flujo, no hay nada que editar); si corrés el alta antes del cambio de DNS, la invitación apunta a un host que todavía no sirve esta web.

### H.11 Reemitir la invitación del gerente (`reemitir-invitacion-de-cliente.yml`)

**Por qué existe (caso real, 27/11/2026).** El enlace del mail lleva un token que se calcula con `PEDERNAL_SECRETO_INVITACIONES` **en el momento de enviar**, y la base guarda su hash, calculado al emitir con el secreto del alta. Si el cron manda el mail con un despliegue que todavía tiene el secreto **anterior**, el enlace no coincide con el hash y la web responde «INVITACION_NO_ENCONTRADA»; el trabajo de envío queda HECHO (no se puede volver a procesar) y Resend recuerda 24 h la clave del envío, así que redesplegar después no arregla esa invitación. **Orden en cualquier alta: el secreto nuevo tiene que estar desplegado ANTES de que el cron mande el mail.** El alta escribe el secreto y crea la empresa en la misma corrida, antes de que haya un despliegue con él: por eso, **después de cada alta, corré «Reemitir la invitación del gerente»** (o, si el mail ya salió roto, es la salida).

**Qué hace, en UNA corrida** (solo `main`, frase `REEMITIR CLIENTE-HDN`, con tu aprobación, mismo grupo de concurrencia que migrar, candado de host y login temporal con cierre siempre):

1. Revisa que haya **una** empresa en alta pendiente (nadie aceptó), **una** sola invitación pendiente (la del gerente) y un administrador de plataforma. Con otra invitación pendiente (p. ej. de un empleado) se corta: rotar el secreto la dejaría inválida.
2. Genera un secreto de invitaciones **nuevo** en el runner (enmascarado) y lo escribe en el proyecto de Vercel del cliente.
3. Despliega la web con la CLI de Vercel (versión fija) y espera a que esté lista. Si no hay despliegue, **no reemite**. Además, antes de emitir, comprueba con la API de Vercel que **el último despliegue de producción es el que acaba de hacer y está listo (READY)**; si no, corta. La CLI no ve el secreto nuevo (el paso lo borra de su entorno).
4. Recién ahí reemite la invitación (otro id y otro token, 24 h; la anterior queda revocada). El mail sale por la cola con el despliegue que ya tiene el secreto nuevo.

No verifica `/api/salud` (H.5: la dirección técnica está protegida). **Repetir DESPUÉS de una corrida que terminó bien reemite otra vez:** revoca la invitación pendiente (cuyo enlace puede ya haber llegado al gerente), manda otro mail, rota el secreto de nuevo y vuelve a desplegar. Solo es idempotente (devuelve la misma invitación, sin otro mail) si la corrida anterior falló **antes** de reemitir. **Cada aprobación de este flujo también despliega el HEAD de `main` a producción del hotel.** El flujo nunca cambia el email del gerente (no usa `emailNuevo`). Necesita en el Environment los mismos secretos y la misma variable que el despliegue (`PEDERNAL_DB_DUENO_DIRECTA`, `PEDERNAL_VERCEL_TOKEN`, `PEDERNAL_HOST_DE_LA_BASE`); no hace falta el secreto `PEDERNAL_ALTA_DE_CLIENTE`.

### H.12 Ajustar las perillas de un cliente (`ajustar-perillas-de-cliente.yml`)

Enciende en la base del cliente las perillas del plan que no vienen encendidas: la lista vive en `scripts/clientes/<codigo>-perillas.json` (versionada, sin secretos). Para hdn: `composiciones_con_perdida`, `subcomposiciones`, `composiciones_por_tamano`, `lotes`, `calidad_de_lote`, `produccion`, `conjuntos`, `salon`, `venta_por_fracciones_y_peso`, `recepcion_separada` y `conciliacion_de_tres_vias` encendidas, y `cajas_por_sucursal` en ILIMITADO. `vidriera_por_qr` y `vidriera_modelo_libro` ya vienen encendidas en el plan y `facturar_antes_de_cobrar` queda APAGADA a propósito (el flujo nunca la enciende).

- **Dos modos.** `ver` muestra el estado de cada perilla y NO escribe; `aplicar` (frase `AJUSTAR PERILLAS CLIENTE-HDN`) ajusta solo las que faltan. Corré `ver` primero. Los dos piden tu aprobación en el Environment y el candado de host (H.2).
- **Cómo ajusta.** Con el caso de plataforma `ajustarPerilla` (solo ADMIN): solo **inserción**, «la última decisión manda»; se revierte con otro ajuste (`DEL_PLAN`) y no borra nada. Deja la constancia de quién y cuándo en la auditoría de plataforma y en la de cada empresa. Valida contra el catálogo (una perilla con `requiere` no se enciende si su requerida está apagada).
- **Repetir es seguro:** lo que ya está como se pide se saltea; un ajuste programado pendiente de la misma perilla corta antes de aplicar nada.
- **Sin snapshot ni rama de respaldo de Neon** (decisión del orquestador): el flujo no usa `NEON_API_KEY`. Si querés un respaldo antes de «aplicar», lo tomás a mano en la consola de Neon.
- **Después de aplicar**, la barra de la web muestra los módulos que dependían de esas perillas (p. ej. `salon` muestra Salón y Mesas). Cambiar la lista a futuro es un cambio de ese archivo (un PR) y volver a correr `ver` y `aplicar`.

### H.13 Activar los módulos de un cliente (`activar-modulos-de-cliente.yml`)

El alta (H.10) corre una sola vez y no cambia el plan después: un módulo que pasó a `disponible` más tarde no llega solo, y el hotel no tiene consola de plataforma. Este flujo agrega a su plan y activa en su empresa los módulos que elijas de una **lista cerrada que sale del catálogo** (`listaCerradaDeModulos` en `scripts/ejecutar-activar-modulos-de-cliente.ts`: los módulos `disponible` y no obligatorios; lo que se abra o cierre en `main` entra o sale solo). Nunca se escribe un módulo a mano fuera de esa lista: uno desconocido, `en_desarrollo`, obligatorio, repetido o una selección vacía se rechaza sin tocar nada.

- **Cuatro modos.** `ver` (diagnóstico, no escribe y no pide selección); `aplicar` (frase `ACTIVAR MODULOS CLIENTE-HDN`) y `desactivar` (frase `DESACTIVAR MODULOS CLIENTE-HDN`), estos dos con el campo «modulos» (nombres separados por comas y sin espacios, p. ej. `caja,venta_sin_emision`); y `todo` (frase `ACTIVAR TODO CLIENTE-HDN`, sin «modulos»): cada vez que corre deja todo encendido, completando lo que falta (ver abajo). Los que escriben piden tu aprobación en el Environment y el candado de host (H.2).
- **Primero `ver`.** Imprime, por cada módulo de la lista cerrada, si está en el plan vigente, si está activado en la empresa y su estado: **ACTIVO** (en el plan y activado), **SOLO LECTURA** (activado pero fuera del plan vigente) o **NO ACTIVO**; más el plan que rige, los cambios de plan programados y si hay un borrador. Sin datos personales.
- **Cómo se corre `aplicar` (dos días).** Una suba de plan exige los días de anticipación de la política vigente (hoy 1): el plan nuevo rige **desde las 00:00 del día siguiente (hora de Argentina)**. (1) `aplicar` con la selección: publica una versión nueva del plan (módulos vigentes ∪ la selección, mismo nombre y mismas perillas), se la asigna al tenant y avisa desde cuándo rige; no activa nada todavía. (2) Desde ese día, el mismo `aplicar` otra vez: activa cada módulo de la selección en la empresa, en el orden de sus `requiere`. Si un módulo requiere otro que no va en la selección ni está activo, lo rechaza y lo dice. (3) Verificá en la consola de la empresa (o en la barra de la web) que el módulo figura activo, o corré `ver` y mirá que diga ACTIVO.
- **`todo` (no hay que elegir).** (a) **Módulos:** todos los de la lista cerrada, con el mismo ritmo de dos días: corrés `todo` hoy (publica y asigna el plan nuevo, y ya enciende las perillas) y otra vez mañana, después de las 00:00 (activa los módulos); ahí queda todo y repetirlo no cambia nada. (b) **Perillas:** todas (incluida `facturar_antes_de_cobrar`) las de tipo INTERRUPTOR del catálogo vigente quedan encendidas, en el orden de sus `requiere`, con las mismas garantías de H.12 (solo inserción, «la última decisión manda», con auditoría, reversible con otro ajuste); las que el plan ya trae encendidas no se ajustan. **No toca** las perillas de tipo LÍMITE ni las de la lista cerrada de excepciones del código (`PERILLAS_QUE_TODO_NO_ENCIENDE`), hoy vacía: una perilla nueva que no deba encenderse sola se agrega ahí con decisión. **Atención: `facturar_antes_de_cobrar` cambia el flujo de cobro** (permite facturar un ticket sin cobrarlo) y `scripts/clientes/hdn.json` la declara apagada; el dueño dijo (10/12/2026) «es un negocio mío, no cobro esas funciones, y se puede facturar antes de cobrar». SUPUESTO: «se puede» = autorizado a encenderla; si la querés apagada, se revierte con un ajuste puntual (costo: un ajuste) y el alta no la vuelve a tocar. `ver` la marca como `[CAMBIA EL FLUJO DE COBRO]`. `ver` lista EXACTAMENTE lo que `todo` encendería y lo que deja afuera (módulos, perillas, excepciones con su motivo y los límites) para que lo revises antes. `todo` es de ida: no hay «apagar todo»; apagar es con `desactivar` o con un ajuste puntual de la perilla.
- **Cómo cambia datos.** Solo con casos de plataforma que ya existen (`guardarBorradorDePlan`, `publicarVersionDePlan`, `asignarPlan`, `activarModuloDeEmpresa`, `desactivarModuloDeEmpresa` y, en `todo`, `ajustarPerilla`): solo **inserción**, con la constancia de quién y cuándo en la auditoría de plataforma y en la de la empresa. Con el login temporal del rol de plataforma (vence a los 30 minutos y se cierra siempre). `aplicar` y `desactivar` no tocan perillas; ninguno toca marca ni dominios. Para las perillas, `todo` usa el caso `ajustarPerilla` (el de H.12).
- **Repetir es seguro.** Cada paso mira el estado antes de actuar; las claves de idempotencia salen del contenido del plan y de la versión del módulo en la empresa. Un borrador del plan distinto del que arma el flujo, o un cambio de plan programado que no sirve, **frena todo** sin pisar el trabajo de nadie.
- **Volver atrás.** `desactivar` con la selección desactiva esos módulos (sin borrar nada: los datos del módulo quedan guardados) y NO toca el plan: una versión publicada queda congelada para siempre. Activar de nuevo después funciona.
- **Sin snapshot ni rama de respaldo de Neon** (mismo criterio que H.12): no usa `NEON_API_KEY` ni migra. Si querés un respaldo antes de «aplicar», lo tomás a mano en la consola de Neon.

### H.14 Copias de seguridad (`respaldar-cliente.yml` y `probar-restauracion-de-cliente.yml`)

Copia de seguridad a demanda, gratis, de la base entera de un cliente (hoy, `cliente-hdn`): descarga a tu PC y, opcional, una copia cifrada en un bucket privado de Cloudflare R2 (se conservan las 12 más recientes, nunca menos de 3). Diseño completo:
`PR-ARCH-copias-de-seguridad-DISENO.md` (repositorio de documentos). **Séptimo flujo de un cliente con la cadena del dueño** (excepción nueva del `CLAUDE.md`): es de SOLO LECTURA, nunca usa `NEON_API_KEY` y la copia se verifica en la misma corrida (una restauración de control en un `postgres:18` descartable del runner, nada que ver con Neon) antes de cifrarla o entregarla.

**En Cloudflare (una vez):**

1. Creá la cuenta gratuita de Cloudflare.
2. **R2 → Create bucket**: un nombre para el bucket (por ejemplo `pedernal-respaldos`), **acceso privado** (no activar «Public access» ni dominio público). Es un bucket **solo para respaldos**, separado del que usa la aplicación para los comprobantes y adjuntos. Junto a cada copia cifrada queda, sin cifrar, un manifiesto reducido: fecha y hora, tamaño y huellas del archivo, cantidad de migraciones y la última, y filas y huella por tabla. Nada de nombres de personas, mails, CUIT, direcciones ni claves.
3. **R2 → Manage API tokens → Create API token**: permiso **«Object Read & Write»**, **solo para ese bucket**. Anotá el `Access Key ID`, el `Secret Access Key` (se muestran una sola vez) y el **ID de cuenta**.

**En GitHub (una vez), en el Environment `cliente-hdn` (el mismo de H.2):**

4. Settings → Environments → `cliente-hdn` → Secrets: cargá `PEDERNAL_RESPALDO_FRASE` (una frase larga, 6 o más palabras al azar; **guardala también fuera de GitHub**, en tu gestor de contraseñas y en papel: perderla es perder todas las copias), `PEDERNAL_R2_ACCESS_KEY_ID` y `PEDERNAL_R2_SECRET_ACCESS_KEY`. Variables: `PEDERNAL_R2_CUENTA` (el ID de cuenta de Cloudflare) y `PEDERNAL_R2_BUCKET` (el nombre del bucket). Nombres, nunca valores, en el repositorio.
5. Instalá **Gpg4win** en tu PC (gratis) para poder descifrar una copia bajada a mano.

**Cada vez que quieras una copia:**

6. Actions → **«Respaldar un cliente»** → _Run workflow_ → ambiente `cliente-hdn`, frase `RESPALDAR CLIENTE-HDN` → **aprobá** la corrida (vos, como en las migraciones). Subir a R2 queda tildado por defecto.
7. Al terminar: bajá el artefacto desde la pantalla de la corrida (dura 3 días) y/o mirá en R2 que apareció el archivo. La primera vez, descifrá el archivo bajado con Gpg4win usando tu frase, para confirmar que la tenés bien guardada.

**La base de producción de Pedernal (`produccion`, dueño, 14/12/2026, DEC-CI-003):** los mismos dos workflows respaldan y prueban también la base de producción (Neon `frosty-pond-14815728`), en el Environment `produccion` (el mismo de `migrar.yml`, que ya tiene `PEDERNAL_DB_DUENO_DIRECTA`). Sigue siendo de SOLO LECTURA y no usa `NEON_API_KEY` ni `NEON_PROJECT_ID` aunque ese Environment los tenga. Puede usar el mismo bucket: cada ambiente guarda bajo su prefijo (`respaldos/hdn/`, `respaldos/produccion/`) y la limpieza de uno nunca toca lo del otro.

8. Settings → Environments → `produccion` → Secrets: cargá `PEDERNAL_RESPALDO_FRASE` con una frase **distinta de la del hotel** (otra frase larga al azar, guardada fuera de GitHub igual que la otra: si se filtra una, la otra base sigue a salvo), `PEDERNAL_R2_ACCESS_KEY_ID` y `PEDERNAL_R2_SECRET_ACCESS_KEY`. Variables: `PEDERNAL_R2_CUENTA` y `PEDERNAL_R2_BUCKET` (pueden ser los mismos valores que en `cliente-hdn`).
9. Respaldar: Actions → **«Respaldar un cliente»** → ambiente `produccion`, frase `RESPALDAR PRODUCCION` → aprobá la corrida.
10. Probar la copia: Actions → **«Probar la restauración de un cliente»** → ambiente `produccion`, frase `PROBAR RESTAURACION PRODUCCION`, copia `ultima` (o un prefijo exacto que empiece con `respaldos/produccion/`) → aprobá la corrida.

**Para confiar en una copia (no solo que existe: que se puede usar):** Actions → **«Probar la restauración de un cliente»** → _Run workflow_ → ambiente `cliente-hdn`, frase `PROBAR RESTAURACION CLIENTE-HDN`, copia `ultima` (o el prefijo exacto de otra) → aprobá la corrida. Baja la copia de R2, la descifra, la restaura en un `postgres:18` descartable del runner (no toca Neon) y compara. Conviene correrlo después de la primera copia, una vez por mes, y cada vez que cambies la frase o el bucket.

**Si hay que restaurar de verdad (a mano, el dueño decide):** dentro de las 6 horas, restaurás en la consola de Neon (a un instante). Si pasó más tiempo o se perdió el proyecto: creás un proyecto nuevo y vacío en Neon, una sesión de Ingeniería baja y descifra la copia y la carga ahí (nunca en la rama `production` de uno existente) y recién después cambiás en Vercel las cadenas hacia el proyecto nuevo.
