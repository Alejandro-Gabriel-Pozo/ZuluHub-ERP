import type { TipoDeContexto } from "../../contexto/contexto";
// Con extensión `.ts` a propósito (como `contexto-firmado.ts`, que lo importa y que cargan directamente scripts con Node).
import { ErrorDeConfiguracion } from "./errores.ts";

/**
 * Con qué LOGIN abre su sesión de base cada puerta cuando NO es el de siempre. La base exige que el claim `u` del contexto firmado sea igual a `session_user`
 * (`contexto_firmado()`, migración 0001), así que el token se firma con el nombre del login real. Lo puro de esa decisión vive acá, sin base ni reloj, para poder
 * probarlo y mutarlo entero (nivel CRITICO: es autorización y firma). Una sola definición de cada lista de lo permitido; `contexto-firmado.ts` solo la usa.
 */

/**
 * El único rol de sesión distinto de los cuatro de siempre que se puede firmar en la puerta operativa: el login EFÍMERO de la carga de la carta de un cliente (`cargar-carta-de-cliente.yml`),
 * miembro de `pedernal_app`, creado y borrado dentro de la corrida. El prefijo fijo y los 16 dígitos hexadecimales al azar son la lista de lo permitido (nada más pasa).
 * El adaptador que lo crea y el que firma salen de acá.
 */
export const FORMA_DEL_ROL_DE_CARGA = /^carga_tmp_[0-9a-f]{16}$/;

/**
 * Los únicos logins con los que la consola de plataforma puede abrir su sesión de base (lista de lo permitido): el de escritura de siempre y el de SOLO LECTURA de un cliente
 * (`pedernal_plataforma_lectura`, migración 0164). El valor sale del USUARIO de la cadena `PEDERNAL_DB_PLATAFORMA` (`rolDeSesionDePlataforma`), nunca de una variable aparte que
 * pudiera discrepar de la cadena (el síntoma sería cero filas sin explicación).
 */
export const ROLES_DE_SESION_DE_PLATAFORMA: readonly string[] = [
  "pedernal_plataforma",
  "pedernal_plataforma_lectura",
];

/**
 * ¿Este login puede firmarse en esta puerta? La carga de la carta, solo en la operativa y con la forma de la carga; un login de plataforma, solo en la de plataforma.
 * Cualquier otra combinación es falso (falla cerrado).
 */
export function rolDeSesionPermitido(tipo: TipoDeContexto, rolDeSesion: string): boolean {
  return (
    (tipo === "OPERATIVO" && FORMA_DEL_ROL_DE_CARGA.test(rolDeSesion)) ||
    (tipo === "PLATAFORMA" && ROLES_DE_SESION_DE_PLATAFORMA.includes(rolDeSesion))
  );
}

/**
 * El login de plataforma de una cadena de conexión: su usuario, validado contra `ROLES_DE_SESION_DE_PLATAFORMA`. Es la ÚNICA forma de armar el `rolDeSesion` de la conexión de
 * plataforma (la usa `conexionDePlataforma`, que toman los dos sitios que la arman: la puerta de la consola y el ingreso). Falla cerrado: una cadena ilegible o con otro usuario
 * lanza `ErrorDeConfiguracion` que nombra la VARIABLE y nunca la cadena, el usuario ni la clave.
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
