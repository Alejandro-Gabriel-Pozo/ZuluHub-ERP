# Primer despliegue de la consola de plataforma

La consola (`apps/plataforma`) es una aplicación **aparte** de la web de los clientes: su propio proyecto de Vercel, sus propias
credenciales y sus propias cookies. La web de los clientes nunca recibe nada de esto. Esta guía es para el dueño: los
valores se cargan en Vercel y en Google; **no se escriben nunca en el repositorio, en un mensaje ni en un commit**.

El despliegue automático está apagado (`vercel.json` → `deploymentEnabled: false`) y sigue así hasta que el dueño apruebe.

## 1. Lo que se necesita antes

1. Las migraciones **0013 a 0015** aplicadas (preview y después producción, con `migrar.yml`). Sin la 0015, la consola
   responde «En mantenimiento».
2. Un primer administrador cargado con el script del dueño: `npm run plataforma:primer-admin -- <email>`. Sin esto, nadie
   puede entrar a la consola.
3. Un **cliente de Google propio de la consola**, distinto del de la web (ni el mismo identificador ni el mismo secreto).
   En Google Cloud: tipo «Aplicación web»; origen autorizado `https://platform.pedernal.com.ar`; URI de redirección
   autorizada `https://platform.pedernal.com.ar/api/auth/callback/google`.

## 2. El proyecto de Vercel (lo crea el dueño)

- Nuevo proyecto desde este mismo repositorio, **directorio raíz `apps/plataforma`**.
- Activar **«Include files outside root directory in the Build Step»** (Settings → General → Root Directory). Sin esto la
  compilación falla: la consola importa la interfaz de `apps/web/ui` y la composición de `src/`.
- Región de funciones `gru1` (ya está en `vercel.json`).
- Dominio: `platform.pedernal.com.ar`.
- No activar despliegues automáticos hasta la aprobación final.

## 3. Variables de entorno del proyecto (solo los nombres; los valores los carga el dueño)

| Nombre                             | Para qué                                                                                                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PEDERNAL_HOST_DE_LA_CONSOLA`      | El host de la consola (el dominio de arriba, sin `https://`). De acá sale el origen del ingreso y contra él se compara cada sesión.                                                                  |
| `PEDERNAL_AUTH_SECRETO_PLATAFORMA` | Secreto de ingreso de la consola. Distinto del de la web.                                                                                                                                            |
| `PEDERNAL_HOSTS_PROTEGIDOS`        | Los hosts de los proyectos de la plataforma (consola, aplicación, landing), separados por comas y sin `https://`. Ningún cliente puede registrarlos ni activarlos. Sin ella, «Dominios» no funciona. |
| `GOOGLE_CLIENT_ID_PLATAFORMA`      | Identificador del cliente de Google de la consola.                                                                                                                                                   |
| `GOOGLE_CLIENT_SECRET_PLATAFORMA`  | Secreto del cliente de Google de la consola.                                                                                                                                                         |
| `PEDERNAL_DB_AUTENTICACION`        | Conexión del rol de autenticación (segundo factor y sesiones).                                                                                                                                       |
| `PEDERNAL_DB_PLATAFORMA`           | Conexión del rol de plataforma. **Solo existe en este proyecto.**                                                                                                                                    |
| `PEDERNAL_CLAVE_CONTEXTO`          | Clave que firma el contexto de cada pedido.                                                                                                                                                          |
| `PEDERNAL_SECRETO_INVITACIONES`    | Secreto de las invitaciones: lo necesita el alta de empresa **y también suspender una persona**.                                                                                                     |

Si falta alguna, el pedido falla cerrado con una referencia `PD-XXXX-XXXX`; el **nombre** de la variable que falta queda
en los registros de la función, nunca en la pantalla.

### 3.1 Cargar las cuatro variables de base y de claves sin ver ningún valor (solo `preview`)

Las cuatro que son secretos de base o de firma (`PEDERNAL_DB_AUTENTICACION`, `PEDERNAL_DB_PLATAFORMA`, `PEDERNAL_CLAVE_CONTEXTO`,
`PEDERNAL_SECRETO_INVITACIONES`) no se pegan a mano: las genera y las carga el flujo **Cargar entorno de la consola (solo preview)**
(`cargar-entorno-consola.yml`), con tu aprobación en GitHub. Nadie ve ningún valor. Las otras cuatro (host, secreto de ingreso y
cliente de Google) las seguís cargando vos; el flujo solo avisa por nombre si están o faltan.

Una sola vez, antes de la primera corrida:

1. **Migrar la base de preview.** En GitHub, Actions, **Migrar (preview y producción)**, elegí `main`, ambiente `preview` y `aplicar`.
   Aplica la migración 0088 (el rol de ingreso propio de la consola). Si el Environment `preview` tiene el secreto
   `PEDERNAL_CLAVE_CONTEXTO` con la clave de la web, dejalo como está: no hace falta tocarlo.
2. **Crear el token de Vercel del flujo.** En vercel.com, Settings de tu cuenta, Tokens, **Create**: nombre `pedernal-consola-preview`, equipo
   `alepozod`, **alcance a los dos proyectos** (`pedernal-erp` y `pedernal-plataforma`) y vencimiento corto (7 días). Copialo una vez.
3. **Cargarlo en GitHub.** Settings del repositorio, Environments, `preview`, **Add secret**: nombre exacto `PEDERNAL_VERCEL_TOKEN_CONSOLA`
   (no es el mismo que `PEDERNAL_VERCEL_TOKEN`). Pegá el token ahí y en ningún otro lugar. Cuando venza, creá otro y reemplazalo.
4. **Correr el flujo.** Actions, **Cargar entorno de la consola (solo preview)**, `main`, escribí `CARGAR CONSOLA PREVIEW` y, **la primera
   vez, marcá «rotar»** (los valores que cargaste a mano antes no se pueden leer ni comparar: se reemplazan por valores nuevos que
   coinciden entre sí). Aprobá el Environment. El informe nombra qué se cargó; no muestra valores.
5. **Redesplegar** el último despliegue de preview de la consola (y el de la web: el secreto de invitaciones cambió). Las invitaciones de
   preview que estaban pendientes hay que **reenviarlas**.

Orden completo para el dueño: **mergear** el cambio, **migrar preview** (paso 1), **crear el token** (pasos 2 y 3), **correr el flujo con «rotar»**
(paso 4) y **redesplegar** (paso 5).

Cosas que cambian y conviene saber:

- El secreto `PEDERNAL_SECRETO_INVITACIONES` del Environment `preview` de GitHub (el que usa **Preparar la empresa de pruebas**) queda
  **desactualizado** después de «rotar» y nadie puede leerlo para igualarlo: **borralo o dejá de usarlo**. Ese flujo queda en desuso con la
  consola; si el rol de plataforma tiene el login permanente, **no puede abrirlo** (falla temprano, con un mensaje claro) y **no lo cierra**.
- El login permanente de `pedernal_plataforma` existe **solo en preview** (decisión del 19/11) y vence a los 90 días si nadie corre el flujo.

Después: corrida normal (sin «rotar») cada menos de 90 días. No cambia nada de lo cargado y renueva la vigencia del login de los dos roles; si
pasan 90 días sin correrlo, la consola de preview deja de poder entrar a la base (falla cerrada) hasta que se corra de nuevo. Si una corrida
falla a mitad, el informe nombra lo que ya quedó escrito en Vercel: repetirla con «rotar» lo deja consistente.

## 4. Primera vista previa: qué comprobar

1. Abrir `/ingreso`: se ve «Ingresar con Google». Con una cuenta que **no** es de la lista aparece «No pudimos iniciar
   sesión…». Con el administrador cargado, Google vuelve a la consola.
2. **Primera vez:** la consola lleva a `/ingreso/alta`: QR, clave en texto y diez códigos de recuperación (se ven una sola
   vez). Escanear con la aplicación de autenticación, tildar «Guardé los códigos» y confirmar con el primer código.
3. **Siguientes veces:** Google y después las seis cifras (`/ingreso/codigo`). Un código equivocado y una cuenta no
   habilitada muestran **exactamente el mismo texto**.
4. Dejar la consola quieta 25 minutos: aparece «¿Seguís ahí?». «Seguir» renueva; a los 30 minutos sin uso la sesión se
   cierra y se vuelve al ingreso.
5. «Cerrar sesión» vuelve a `/ingreso`; atrás en el navegador no deja ver la consola.
6. Comprobar en las herramientas del navegador que la cookie es `__Host-pd_plat.session_token` y que **no** existe ninguna
   `pd_emp` ni `pd_empresa`.
7. Comprobar que `/ingreso/alta` responde con `Cache-Control: private, no-store`.
8. Comprobar el encabezado de IP de confianza para el límite de intentos (mismo punto 14 de la guía de la web).

## 5. La consola de un cliente con base propia (hoy, Hoteles del Neuquén; solo lectura)

Decisión del dueño, 14/12/2026, «Si» (DEC-CI-004; FICHA-HDN-1 opción A y FICHA-HDN-1b): la consola de HDN es **otra instancia del mismo código**, con su propio proyecto de Vercel,
apuntando a la base del hotel y **solo de lectura** en esta etapa (la base lo impide: la consola entra con el rol `pedernal_plataforma_lectura`, que solo puede leer; el rol que escribe,
`pedernal_plataforma`, sigue **sin login** en la base del hotel). Vive en un subdominio **de Pedernal**, nunca del hotel. Pasar a escritura (etapa 2) es otra decisión.

| Qué                   | Valor                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Proyecto de Vercel    | `pedernal-plataforma-hdn` (equipo `alepozod`). El nombre exacto importa: los workflows lo buscan por nombre.                         |
| Host                  | `consola-hdn.pedernal.com.ar`                                                                                                        |
| Environment de GitHub | `cliente-hdn` (el mismo de `migrar.yml` y de los demás flujos del hotel; revisor obligatorio: vos)                                   |
| Cargar sus variables  | `Actions → Cargar entorno de la consola de un cliente` (`cargar-entorno-consola-de-cliente.yml`), frase `CARGAR CONSOLA CLIENTE-HDN` |
| Desplegarla           | `Actions → Desplegar un cliente`, superficie `consola` (`desplegar-cliente.yml`), frase `DESPLEGAR CONSOLA CLIENTE-HDN`              |

### 5.1 Lo que hacés vos, en orden (una sola vez)

1. **Base del hotel al día.** Los dos flujos de abajo se niegan a correr si a la base le falta una migración. `Actions → Migrar`, ambiente `cliente-hdn`: `ver`, y si faltan, `aplicar`
   con su frase (crea antes la rama de respaldo).
2. **Proyecto de Vercel.** Nuevo proyecto `pedernal-plataforma-hdn` desde este repositorio, **directorio raíz `apps/plataforma`**, y activado **«Include files outside root directory in the
   Build Step»** (Settings → General → Root Directory; sin esto la compilación falla). Región de funciones `gru1` (ya está en `vercel.json`). **No lo conectes a Git** (o desconectalo en
   Settings → Git si Vercel lo conectó al crearlo): se despliega solo con el workflow, igual que `pedernal-hdn` (`apps/web/PRIMER-DESPLIEGUE.md`, H.5).
3. **Dominio.** En el proyecto, Settings → Domains: `consola-hdn.pedernal.com.ar`. En el DNS de `pedernal.com.ar`, el registro que Vercel te indique para ese host.
4. **Cliente de Google propio de esta consola** (distinto del de la web del hotel y del de `platform.pedernal.com.ar`). En Google Cloud: tipo «Aplicación web»; origen autorizado
   `https://consola-hdn.pedernal.com.ar`; URI de redirección autorizada `https://consola-hdn.pedernal.com.ar/api/auth/callback/google`.
5. **Token de Vercel de la consola.** En vercel.com, Settings de tu cuenta, Tokens, Create: nombre `pedernal-consola-hdn`, equipo `alepozod`, **alcance solo al proyecto
   `pedernal-plataforma-hdn`** (si Vercel no permite limitarlo a un proyecto, al equipo: el código solo escribe y despliega en ese proyecto) y vencimiento corto. Copialo una vez.
6. **Cargarlo en GitHub.** Settings del repositorio → Environments → `cliente-hdn` → Add secret: nombre exacto `PEDERNAL_VERCEL_TOKEN_CONSOLA` (no es `PEDERNAL_VERCEL_TOKEN`, que es el de
   la web del hotel). Pegalo ahí y en ningún otro lugar. Cuando venza, creá otro y reemplazalo.
7. **Hosts protegidos.** Sumá `consola-hdn.pedernal.com.ar` a la variable `PEDERNAL_HOSTS_PROTEGIDOS` del Environment `cliente-hdn` (Settings → Environments → `cliente-hdn` → Variables):
   así nadie puede registrarlo como dominio de un cliente en la base del hotel.
8. **Tus variables en el proyecto de la consola** (Vercel → `pedernal-plataforma-hdn` → Settings → Environment Variables, destino **Production**, sensibles):

   | Nombre                             | Valor                                                                                                                                    |
   | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
   | `PEDERNAL_HOST_DE_LA_CONSOLA`      | `consola-hdn.pedernal.com.ar` (sin `https://`)                                                                                           |
   | `PEDERNAL_AUTH_SECRETO_PLATAFORMA` | Un secreto de ingreso NUEVO, propio de esta consola (distinto del de `platform.pedernal.com.ar` y de la web)                             |
   | `GOOGLE_CLIENT_ID_PLATAFORMA`      | El del paso 4                                                                                                                            |
   | `GOOGLE_CLIENT_SECRET_PLATAFORMA`  | El del paso 4                                                                                                                            |
   | `PEDERNAL_HOSTS_PROTEGIDOS`        | Los hosts de la plataforma, separados por comas y sin `https://`, **incluido `consola-hdn.pedernal.com.ar`** (la misma lista del paso 7) |

9. **Cargar las variables que nadie ve.** `Actions → Cargar entorno de la consola de un cliente`, `main`, ambiente `cliente-hdn`:
   - primero modo **`ver`** (no cambia nada): dice qué variables están y cuáles faltan (por nombre) y el estado de los tres logins; `pedernal_plataforma` tiene que decir «cerrado (sin login)»;
   - después modo **`aplicar`**, frase `CARGAR CONSOLA CLIENTE-HDN` y, **la primera vez, «rotar» tildado**. Aprobás el Environment. Carga `PEDERNAL_DB_PLATAFORMA` (con el rol de
     **lectura**), `PEDERNAL_DB_AUTENTICACION` y `PEDERNAL_CLAVE_CONTEXTO` (propia de esta consola, instalada en la base del hotel). No muestra valores.
10. **Desplegar.** `Actions → Desplegar un cliente`, `main`, ambiente `cliente-hdn`, superficie **`consola`**, frase `DESPLEGAR CONSOLA CLIENTE-HDN`. Aprobás el Environment. Termina en
    verde solo si `https://consola-hdn.pedernal.com.ar/ingreso` contesta la pantalla de ingreso; si el DNS todavía no apunta, termina en rojo («NO VERIFICADO» o error) aunque el
    despliegue esté bien: mirá el estado en Vercel y repetí cuando el dominio responda.
11. **Entrar** (sección 4 de esta guía, con el host de la consola del hotel): Google, y la primera vez el alta del segundo factor. El administrador de plataforma de la base del hotel es el
    que sembró el alta del hotel (`alta-de-cliente.yml`).

Qué **no** se carga: `PEDERNAL_SECRETO_INVITACIONES`. En solo lectura no se emiten invitaciones ni se suspende a nadie, y la consola lo lee recién al intentarlo (entonces falla cerrado).
`PEDERNAL_DB_PLATAFORMA` nunca lleva la cadena del rol que escribe.

### 5.2 Después

- **Cada menos de 90 días:** `Cargar entorno de la consola de un cliente` en `aplicar` **sin** «rotar»: no cambia nada de lo cargado y renueva la vigencia de los dos logins. En `ver`
  avisa «renovar pronto» cuando a un login le quedan menos de 30 días. Si pasan 90 días sin renovar, la consola deja de entrar a la base (falla cerrada) hasta que se corra de nuevo.
- **Cada versión nueva:** `Migrar` del hotel (si hay migraciones) y `Desplegar un cliente` con superficie `consola` (y con `web` para la app del hotel, como siempre).
- **Si una corrida de carga falla a mitad,** el informe nombra lo que ya quedó escrito en Vercel: repetila con «rotar».
- **Marcha atrás:** quitar el dominio y pausar o borrar el proyecto en Vercel; para cerrar también la base, una corrida que deje sin login a los dos roles se pide aparte (hoy el flujo
  no la tiene: solo abre y renueva).

### 5.3 Qué impide el código (y qué no)

- El proyecto y el host no se escriben a mano: salen del código del cliente (`pedernal-plataforma-<codigo>` y `consola-<codigo>.pedernal.com.ar`, `CLIENTES_CON_CONSOLA`), y Vercel
  tiene que confirmar el proyecto por nombre en el equipo `alepozod` antes de escribir o desplegar.
- Los únicos roles a los que el flujo da login son `pedernal_plataforma_lectura` y `pedernal_autenticacion_plataforma`; si `pedernal_plataforma` tuviera login, no se carga nada
  (se comprueba antes, dentro de la misma transacción y al final). Lo fijan `workflow-cargar-entorno-consola-de-cliente.test.ts` (con una violación inyectada por cerradura) y
  `workflows-y-neon.test.ts`.
- **No verificado** (no hay acceso a Vercel desde el repositorio): que el token pueda limitarse a un solo proyecto, que la CLI respete la carpeta raíz `apps/plataforma` con
  «Include files outside root directory», y que `/ingreso` responda sin sesión en el dominio propio. La primera corrida lo confirma; si falla, el registro lo dice y no deja nada a medias.
