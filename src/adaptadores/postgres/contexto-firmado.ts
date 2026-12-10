import { createHmac } from "node:crypto";
import pg from "pg";
import type { ActorDePlataforma, Contexto, TipoDeContexto } from "../../contexto/contexto";
// Con extensión `.ts` a propósito (como `estado-de-migraciones.ts`): `scripts/instalar-clave-de-contexto.ts` lo
// carga directamente con Node, que borra los tipos pero no resuelve imports sin extensión.
import { esUuidCanonico, type UsuarioAuthId } from "../../primitivas/identificadores/marca.ts";
import { ErrorDeConfiguracion } from "./errores.ts";

/**
 * Contexto firmado (ADR-011, endurecido en H2).
 *
 * El servidor ya no fija `app.empresa_id` & co. (variables de usuario que cualquier rol limitado
 * puede pisar con `set_config`): firma un token con una clave que solo conocen el servidor y la
 * base, y lo fija como única variable `app.ctx`. La función `contexto_firmado()` de la migración
 * 0001 lo verifica y de ahí leen las políticas. Formato:
 *
 *     v1.<kid>.<payloadHex>.<macHex>
 *
 * - `payloadHex`: hex del JSON UTF-8 `{u, e, t, p, i, x, a, s}` (claves cortas, siempre en ese orden).
 *   `a` es el actor de plataforma (id del administrador o `sistema`); vale `null` en las demás puertas.
 *   `s` es el usuario autenticado (uuid canónico): lo llevan la sesión y la invitación; `null` en las demás.
 * - `macHex`: HMAC-SHA256 hex del texto `v1.<kid>.<payloadHex>` con el secreto de la clave `kid`.
 */

/** NOMBRE de la variable de entorno con la clave (`<kid>:<hex>`). El valor lo carga el dueño. */
export const PEDERNAL_CLAVE_CONTEXTO = "PEDERNAL_CLAVE_CONTEXTO";

/** Cuánto vale un token desde que se firma. Se firma de nuevo en cada intento de una transacción. */
export const VIGENCIA_DEL_CONTEXTO_EN_S = 300;

const KID_MAXIMO = 32767; // smallint
const HEX_MINIMO = 64; // 32 bytes

/** El actor `a` del barrido y de los procesos de plataforma que no son una persona. */
export const ACTOR_DE_SISTEMA = "sistema";

/**
 * El actor de plataforma tal como se FIRMA en el claim `a` y tal como la base lo compara: el id del
 * administrador (uuid canónico en minúsculas) o `sistema`. Es la única definición: lo que firma el
 * contexto y lo que escriben los adaptadores de plataforma (auditoría, idempotencia) sale de acá, así
 * que no pueden diferir. Un id que no es un uuid canónico lanza `RangeError`.
 */
export function actorFirmado(actor: ActorDePlataforma): string {
  if (actor.tipo === "SISTEMA") return ACTOR_DE_SISTEMA;
  // La base compara el actor como TEXTO con `admin_plataforma.id::text`: tiene que ser canónico.
  if (!esUuidCanonico(actor.id)) {
    throw new RangeError("el id del administrador debe ser un uuid canónico en minúsculas");
  }
  return actor.id;
}

/**
 * El usuario tal como se FIRMA en el claim `s` (uuid canónico en minúsculas): la base lo convierte a `uuid`
 * y lo compara con `persona.usuario_auth_id`. Lo que no es un uuid canónico lanza `RangeError` y no se
 * firma: un `s` raro no se convierte en silencio en «ningún usuario». Es la única definición.
 */
export function usuarioFirmado(usuario: UsuarioAuthId): string {
  if (!esUuidCanonico(usuario)) {
    throw new RangeError("el id del usuario debe ser un uuid canónico en minúsculas");
  }
  return usuario;
}

export type ClaveDeContexto = Readonly<{ kid: number; secreto: Buffer }>;

/**
 * El único rol de sesión distinto de los cuatro de siempre que se puede firmar: el login EFÍMERO de la carga de la carta de un cliente (`cargar-carta-de-cliente.yml`), miembro de `pedernal_app`,
 * creado y borrado dentro de la corrida. La base exige `u` = `session_user` (`contexto_firmado()`), así que ese login firma con SU nombre; el prefijo fijo y los 16 dígitos hexadecimales al azar
 * son la lista de lo permitido (nada más pasa). Una sola definición: el adaptador que lo crea y el que firma salen de acá.
 */
export const FORMA_DEL_ROL_DE_CARGA = /^carga_tmp_[0-9a-f]{16}$/;

/**
 * Los únicos logins con los que la consola de plataforma puede abrir su sesión de base (lista de lo permitido; una sola definición). La base exige `u` = `session_user`:
 * con el login de SOLO LECTURA de un cliente (`pedernal_plataforma_lectura`, migración 0164) el token tiene que llevar ese nombre, y con el de escritura, el de siempre.
 * El valor sale del USUARIO de la cadena `PEDERNAL_DB_PLATAFORMA` (`rolDeSesionDePlataforma`), nunca de una variable aparte que pudiera discrepar de la cadena.
 */
export const ROLES_DE_SESION_DE_PLATAFORMA: readonly string[] = [
  "pedernal_plataforma",
  "pedernal_plataforma_lectura",
];

/**
 * El login de plataforma de una cadena de conexión: su usuario, validado contra `ROLES_DE_SESION_DE_PLATAFORMA`. Es la ÚNICA forma de armar el `rolDeSesion` de la
 * conexión de plataforma: la llaman los dos sitios que la arman (la puerta de la consola y el ingreso), así ninguno puede firmar con otro login que el de su cadena.
 * Falla cerrado: una cadena ilegible o con otro usuario lanza `ErrorDeConfiguracion` que nombra la VARIABLE y nunca la cadena, el usuario ni la clave.
 */
export function rolDeSesionDePlataforma(cadena: string, variable: string): string {
  let usuario = "";
  try {
    usuario = decodeURIComponent(new URL(cadena).username);
  } catch {
    // Sin el error original: su mensaje trae la cadena. Queda el texto vacío, que no está en la lista.
  }
  if (!ROLES_DE_SESION_DE_PLATAFORMA.includes(usuario)) {
    throw new ErrorDeConfiguracion(
      `${variable}: el usuario de la cadena no es un login de plataforma permitido`,
    );
  }
  return usuario;
}

export type RolDeContexto =
  "pedernal_app" | "pedernal_grupo" | "pedernal_trabajos" | "pedernal_plataforma";

/** Lo que lleva el token firmado. `u` es el rol con el que el cliente abre la sesión de base. */
export type CargaDeContexto = Readonly<{
  u: string;
  e: string | null;
  t: string | null;
  p: string | null;
  i: string | null;
  x: number;
  /** Actor de plataforma: id del administrador, `sistema` o `null` (todas las demás puertas). */
  a: string | null;
  /** Usuario autenticado: lo llevan solo la sesión y la invitación; `null` en las demás puertas. */
  s: string | null;
}>;

/** Rol de base de cada puerta. La invitación y la sesión entran por el rol de la aplicación. */
export function rolDeContexto(tipo: TipoDeContexto): RolDeContexto {
  switch (tipo) {
    case "OPERATIVO":
    case "INVITACION":
    case "SESION":
      return "pedernal_app";
    case "GRUPO":
      return "pedernal_grupo";
    case "TRABAJOS":
      return "pedernal_trabajos";
    case "PLATAFORMA":
      return "pedernal_plataforma";
  }
}

/**
 * Parsea `<kid>:<hex>` (hex de al menos 64 caracteres = 32 bytes, cantidad par). Recibe el valor de
 * la variable `PEDERNAL_CLAVE_CONTEXTO`; no lee `process.env`. Si falta o es inválido lanza
 * `ErrorDeConfiguracion` con un mensaje que NUNCA incluye el valor recibido.
 */
export function leerClaveDeContexto(valor: string | undefined): ClaveDeContexto {
  const invalida = (motivo: string) =>
    new ErrorDeConfiguracion(
      `${PEDERNAL_CLAVE_CONTEXTO} inválida: ${motivo} (formato esperado: <kid>:<hex de 64 o más dígitos>)`,
    );
  const texto = valor?.trim() ?? "";
  if (texto === "") throw invalida("falta");
  const partes = texto.split(":");
  if (partes.length !== 2) throw invalida("no tiene la forma <kid>:<hex>");
  const [kidTexto, hex] = partes as [string, string];
  if (!/^[1-9][0-9]{0,4}$/.test(kidTexto) || Number(kidTexto) > KID_MAXIMO) {
    throw invalida(`el kid debe ser un entero entre 1 y ${KID_MAXIMO}`);
  }
  if (!/^[0-9a-fA-F]+$/.test(hex)) throw invalida("el secreto no es hexadecimal");
  if (hex.length % 2 !== 0) throw invalida("el secreto tiene una cantidad impar de dígitos");
  if (hex.length < HEX_MINIMO) throw invalida(`el secreto necesita al menos ${HEX_MINIMO} dígitos`);
  return { kid: Number(kidTexto), secreto: Buffer.from(hex, "hex") };
}

/** Firma una carga ya armada. Es la primitiva; el servidor usa `firmarContexto`. */
export function firmarCarga(clave: ClaveDeContexto, carga: CargaDeContexto): string {
  // Orden fijo de claves: el mismo contexto produce siempre el mismo token (y se puede fijar un vector).
  const json = JSON.stringify({
    u: carga.u,
    e: carga.e,
    t: carga.t,
    p: carga.p,
    i: carga.i,
    x: carga.x,
    a: carga.a,
    s: carga.s,
  });
  const cuerpo = `v1.${clave.kid}.${Buffer.from(json, "utf8").toString("hex")}`;
  const mac = createHmac("sha256", clave.secreto).update(cuerpo, "utf8").digest("hex");
  return `${cuerpo}.${mac}`;
}

/** Qué campos lleva cada puerta. */
function cargaDe(contexto: Contexto, vence: number): CargaDeContexto {
  const u = rolDeContexto(contexto.tipo);
  switch (contexto.tipo) {
    case "OPERATIVO":
      return {
        u,
        e: contexto.empresaId,
        t: null,
        p: contexto.personaId,
        i: null,
        x: vence,
        a: null,
        s: null,
      };
    case "GRUPO":
      return {
        u,
        e: null,
        t: contexto.tenantId,
        p: contexto.personaId,
        i: null,
        x: vence,
        a: null,
        s: null,
      };
    case "INVITACION":
      return {
        u,
        e: null,
        t: null,
        p: null,
        i: contexto.tokenHash,
        x: vence,
        a: null,
        s: contexto.usuarioAuth === null ? null : usuarioFirmado(contexto.usuarioAuth),
      };
    case "SESION":
      return {
        u,
        e: null,
        t: null,
        p: null,
        i: null,
        x: vence,
        a: null,
        s: usuarioFirmado(contexto.usuarioAuth),
      };
    case "PLATAFORMA":
      return {
        u,
        e: null,
        t: null,
        p: null,
        i: null,
        x: vence,
        a: actorFirmado(contexto.actor),
        s: null,
      };
    case "TRABAJOS":
      return { u, e: null, t: null, p: null, i: null, x: vence, a: null, s: null };
  }
}

/**
 * Firma el contexto de una transacción. `ahoraEnSegundos` es el RELOJ REAL del servidor (el
 * adaptador pasa `Math.floor(Date.now() / 1000)`), no `contexto.ahora`, que es un dato de negocio.
 */
export function firmarContexto(
  clave: ClaveDeContexto,
  contexto: Contexto,
  ahoraEnSegundos: number,
  /**
   * El login con el que entra la sesión cuando NO es el de la puerta: el efímero de la carga de la carta (`FORMA_DEL_ROL_DE_CARGA`, solo puerta operativa) o uno de
   * `ROLES_DE_SESION_DE_PLATAFORMA` (solo puerta de plataforma).
   */
  rolDeSesion?: string,
): string {
  if (rolDeSesion !== undefined) {
    const permitido =
      (contexto.tipo === "OPERATIVO" && FORMA_DEL_ROL_DE_CARGA.test(rolDeSesion)) ||
      (contexto.tipo === "PLATAFORMA" && ROLES_DE_SESION_DE_PLATAFORMA.includes(rolDeSesion));
    if (!permitido) {
      throw new RangeError(
        "rol de sesión no permitido: solo el login efímero de la carga en la puerta operativa, o un login de plataforma en la de plataforma",
      );
    }
  }
  if (contexto.tipo === "INVITACION" && !/^[0-9a-f]{64}$/.test(contexto.tokenHash)) {
    throw new RangeError("tokenHash debe ser un sha256 en hexadecimal minúsculo (64 caracteres)");
  }
  const carga = cargaDe(contexto, ahoraEnSegundos + VIGENCIA_DEL_CONTEXTO_EN_S);
  return firmarCarga(clave, rolDeSesion === undefined ? carga : { ...carga, u: rolDeSesion });
}

/**
 * Instala la clave en `contexto_clave` (operación y pruebas; la conexión es la del DUEÑO de la base:
 * ningún rol limitado puede tocar esa tabla). Idempotente si el `kid` ya existe con el mismo
 * secreto. Falla si existe con OTRO secreto (la rotación se hace con otro `kid`) o si esa clave fue
 * revocada. Los valores viajan como parámetros y ningún mensaje de error incluye el secreto.
 */
export async function instalarClaveDeContexto(
  urlDueno: string,
  clave: ClaveDeContexto,
): Promise<void> {
  const hex = clave.secreto.toString("hex");
  const cliente = new pg.Client({ connectionString: urlDueno });
  await cliente.connect();
  try {
    await cliente.query(
      "INSERT INTO contexto_clave (kid, secreto) VALUES ($1, decode($2, 'hex')) ON CONFLICT (kid) DO NOTHING",
      [clave.kid, hex],
    );
    const { rows } = await cliente.query<{ igual: boolean; vigente: boolean }>(
      "SELECT secreto = decode($2, 'hex') AS igual, vigente FROM contexto_clave WHERE kid = $1",
      [clave.kid, hex],
    );
    const fila = rows[0];
    if (fila === undefined) {
      throw new ErrorDeConfiguracion(`no se pudo instalar la clave de contexto kid ${clave.kid}`);
    }
    if (!fila.igual) {
      throw new ErrorDeConfiguracion(
        `ya existe la clave de contexto kid ${clave.kid} con otro secreto: la rotación se hace con otro kid`,
      );
    }
    if (!fila.vigente) {
      throw new ErrorDeConfiguracion(`la clave de contexto kid ${clave.kid} está revocada`);
    }
  } finally {
    await cliente.end();
  }
}

/**
 * ¿Hay ALGUNA clave en `contexto_clave` (vigente o revocada)? Lectura con la conexión del DUEÑO de la base, para que
 * `cargar-entorno` no genere una clave nueva cuando la base ya tiene una: la que está en la base solo se recupera
 * de donde la cargó el dueño, y reemplazarla sin rotación (otro `kid`) dejaría a la aplicación sin poder firmar.
 * Ante la duda, «hay» (cualquier fila cuenta).
 */
export async function hayClavesDeContextoInstaladas(urlDueno: string): Promise<boolean> {
  const cliente = new pg.Client({ connectionString: urlDueno });
  await cliente.connect();
  try {
    const { rows } = await cliente.query<{ hay: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM contexto_clave) AS hay",
    );
    return rows[0]?.hay !== false;
  } finally {
    await cliente.end();
  }
}

/**
 * La clave de contexto VIGENTE de la base, en la forma `<kid>:<64 hexadecimales>` (la de `PEDERNAL_CLAVE_CONTEXTO`), o `null` si no hay ninguna vigente. Lectura con la conexión del DUEÑO, que es el
 * único que puede leer `contexto_clave`. Si hay varias vigentes (una rotación en curso), la de mayor `kid`. La usa el alta de un cliente para firmar con la clave que ya instaló `cargar-entorno`, sin
 * que nadie la copie a GitHub. El valor devuelto es secreto: quien llama lo tapa y no lo imprime.
 */
export async function leerClaveDeContextoVigente(urlDueno: string): Promise<string | null> {
  const cliente = new pg.Client({ connectionString: urlDueno, connectionTimeoutMillis: 15_000 });
  await cliente.connect();
  try {
    const { rows } = await cliente.query<{ kid: number; hex: string }>(
      "SELECT kid, encode(secreto, 'hex') AS hex FROM contexto_clave WHERE vigente ORDER BY kid DESC LIMIT 1",
    );
    const fila = rows[0];
    return fila === undefined ? null : `${String(fila.kid)}:${fila.hex}`;
  } finally {
    await cliente.end();
  }
}

/** Firma con el reloj real del servidor (lo que hace cada transacción); `rolDeSesion` solo para la carga de la carta y la consola de plataforma (ver `firmarContexto`). */
export function firmarAhora(
  clave: ClaveDeContexto,
  contexto: Contexto,
  rolDeSesion?: string,
): string {
  return firmarContexto(clave, contexto, Math.floor(Date.now() / 1000), rolDeSesion);
}
