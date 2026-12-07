import { randomBytes } from "node:crypto";
import pg from "pg";
import { FORMA_DEL_ROL_DE_CARGA } from "./contexto-firmado";
import { ErrorDeConfiguracion } from "./errores";
import { hostConPooler } from "./migraciones";
import { cadenaDeRol, claveAlAzar } from "./roles-de-la-aplicacion";

/**
 * El login EFÍMERO de la carga de la carta de un cliente (workflow `cargar-carta-de-cliente.yml`; decisión del dueño, 02/12/2026): un rol `carga_tmp_<16 hex>` miembro de `pedernal_app`,
 * creado y borrado DENTRO de la corrida con la cadena del dueño. No toca la clave de `pedernal_app` (la web sigue entrando igual) ni deja un rol permanente: vence solo a los 30 minutos
 * (`VALID UNTIL`) aunque el runner muera, y la corrida siguiente borra los huérfanos vencidos. Hereda los permisos y las políticas de `pedernal_app` por membresía (NO tiene
 * `BYPASSRLS`, ni superusuario, ni crear roles o bases, ni replicación), así que ve y escribe solo lo que la app y solo de la empresa de su contexto firmado (el token se firma con SU nombre: ver
 * `FORMA_DEL_ROL_DE_CARGA`).
 *
 * LISTA EXACTA de DDL de este archivo (la fija `test/arquitectura/rol-efimero-de-carga.test.ts`): `CREATE ROLE` (con el prefijo y las opciones de arriba, `IN ROLE pedernal_app`) y `DROP ROLE` (solo de
 * un rol con esa forma). Ningún `ALTER ROLE`, `GRANT`, `REVOKE` ni `SET ROLE`. Las sentencias se arman en el servidor con `format(%I, %L)`: ningún valor se pega al texto.
 */

export const ROL_DE_LA_APLICACION = "pedernal_app";
export const VIGENCIA_DEL_ROL_DE_CARGA_EN_MINUTOS = 30;
const CONEXIONES_DEL_ROL_DE_CARGA = 10;

export type RolDeCarga = Readonly<{ rol: string; cadena: string }>;

export type OpcionesDelRolDeCarga = Readonly<{
  /** Para las pruebas: el nombre del rol (por omisión, `carga_tmp_` y 16 dígitos hexadecimales al azar). */
  nombre?: () => string;
  generarClave?: () => string;
}>;

function clienteDelDueno(cadena: string): pg.Client {
  if (hostConPooler(cadena)) {
    throw new ErrorDeConfiguracion("la cadena del dueño apunta al pooler: usá la cadena directa");
  }
  const cliente = new pg.Client({ connectionString: cadena, connectionTimeoutMillis: 30_000 });
  cliente.on("error", () => undefined);
  return cliente;
}

const nombreAlAzar = (): string => `carga_tmp_${randomBytes(8).toString("hex")}`;

/** Borra un rol de la carga (nunca otro: la forma se vuelve a comprobar acá). Idempotente. */
async function borrar(cliente: pg.Client, rol: string): Promise<void> {
  if (!FORMA_DEL_ROL_DE_CARGA.test(rol)) {
    throw new ErrorDeConfiguracion("solo se borra un rol efímero de la carga");
  }
  const { rows } = await cliente.query<{ sentencia: string }>(
    "SELECT format('DROP ROLE IF EXISTS %I', $1::text) AS sentencia",
    [rol],
  );
  const sentencia = rows[0]?.sentencia;
  if (typeof sentencia !== "string") {
    throw new ErrorDeConfiguracion("no se pudo armar la sentencia que borra el rol");
  }
  await cliente.query(sentencia);
}

/**
 * Abre el login efímero: (1) borra los huérfanos VENCIDOS de corridas anteriores (los que tienen la forma y `VALID UNTIL` pasado; uno vigente es de otra corrida en curso y no se toca),
 * (2) crea el rol con una clave al azar que no se escribe en ningún lado, (3) verifica que quedó como se pidió (sin superusuario ni `BYPASSRLS`, miembro de `pedernal_app`). Devuelve la cadena del
 * rol (host y base de la del dueño). Si algo falla después de crearlo, lo borra antes de relanzar.
 */
export async function abrirRolDeCarga(
  cadenaDelDueno: string,
  opciones: OpcionesDelRolDeCarga = {},
): Promise<RolDeCarga> {
  const cliente = clienteDelDueno(cadenaDelDueno);
  await cliente.connect();
  const rol = (opciones.nombre ?? nombreAlAzar)();
  const clave = (opciones.generarClave ?? (() => claveAlAzar()))();
  if (!FORMA_DEL_ROL_DE_CARGA.test(rol)) {
    await cliente.end();
    throw new ErrorDeConfiguracion("el nombre del rol efímero no tiene la forma permitida");
  }
  let creado = false;
  try {
    const { rows: huerfanos } = await cliente.query<{ rolname: string }>(
      "SELECT rolname FROM pg_roles WHERE rolname ~ '^carga_tmp_[0-9a-f]{16}$' AND rolvaliduntil IS NOT NULL AND rolvaliduntil < now()",
    );
    for (const fila of huerfanos) await borrar(cliente, fila.rolname);
    const { rows } = await cliente.query<{ sentencia: string }>(
      "SELECT format('CREATE ROLE %I LOGIN PASSWORD %L VALID UNTIL %L CONNECTION LIMIT %s NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION IN ROLE %I', $1::text, $2::text, (now() + make_interval(mins => $3::int))::text, $4::int, $5::text) AS sentencia",
      [
        rol,
        clave,
        VIGENCIA_DEL_ROL_DE_CARGA_EN_MINUTOS,
        CONEXIONES_DEL_ROL_DE_CARGA,
        ROL_DE_LA_APLICACION,
      ],
    );
    const sentencia = rows[0]?.sentencia;
    if (typeof sentencia !== "string") {
      throw new ErrorDeConfiguracion("no se pudo armar la sentencia que crea el rol");
    }
    creado = true;
    await cliente.query(sentencia);
    const { rows: estado } = await cliente.query<Record<string, unknown>>(
      "SELECT r.rolsuper, r.rolbypassrls, r.rolcreaterole, r.rolcreatedb, r.rolreplication, r.rolcanlogin, pg_has_role(r.rolname, $2::text, 'MEMBER') AS miembro FROM pg_roles r WHERE r.rolname = $1::text",
      [rol, ROL_DE_LA_APLICACION],
    );
    const fila = estado[0];
    if (
      fila === undefined ||
      fila["rolsuper"] !== false ||
      fila["rolbypassrls"] !== false ||
      fila["rolcreaterole"] !== false ||
      fila["rolcreatedb"] !== false ||
      fila["rolreplication"] !== false ||
      fila["rolcanlogin"] !== true ||
      fila["miembro"] !== true
    ) {
      throw new ErrorDeConfiguracion("el rol efímero no quedó como se pidió");
    }
  } catch (falla) {
    if (creado) await borrar(cliente, rol).catch(() => undefined);
    throw falla;
  } finally {
    await cliente.end();
  }
  return { rol, cadena: cadenaDeRol(cadenaDelDueno, rol, clave, false).cadena };
}

/** Borra el login efímero y VERIFICA que ya no existe: si sigue, lanza. Idempotente (cerrar lo cerrado no cambia nada). */
export async function cerrarRolDeCarga(cadenaDelDueno: string, rol: string): Promise<void> {
  const cliente = clienteDelDueno(cadenaDelDueno);
  await cliente.connect();
  try {
    await borrar(cliente, rol);
    const { rows } = await cliente.query("SELECT 1 FROM pg_roles WHERE rolname = $1::text", [rol]);
    if (rows.length > 0) throw new ErrorDeConfiguracion("el rol efímero sigue existiendo");
  } finally {
    await cliente.end();
  }
}
