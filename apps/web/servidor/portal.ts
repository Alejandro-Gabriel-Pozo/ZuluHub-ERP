import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  respuestaDeFalloDelLogo,
  respuestaDelLogo,
} from "../../../src/composicion/respuesta-de-logo";
import {
  guardarElPortal,
  imagenDelPortalParaAdministrar,
  verElPortal,
  type DependenciasDePortalWeb,
  type PortalParaLaPantalla,
} from "../../../src/composicion/portal-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DEL_PORTAL } from "../ui/plantillas/portal/modelo-de-portal";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * El portal de la vidriera: la lectura y la acción de guardar. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida) y llaman a
 * `src/composicion/portal-web.ts`, donde se prueba el resto. El permiso (`vidrieras.administrar_portal`) y la validez de cada dato los decide el servidor, dentro de la transacción: acá no se
 * decide ni se valida nada. La empresa y la persona no viajan: los pone el servidor. Guardar lleva la clave del gesto (`portalId`) y la versión que se vio: repetir no duplica y dos cambios a la
 * vez no se pisan. Chequeo: `test/web/portal-servidor.test.ts`.
 */

const dependencias: DependenciasDePortalWeb = {
  casosDeUso: web.casosDeUsoDePortal,
  consultas: web.consultasDePortal,
  respuesta: dependenciasDeSesion.respuesta,
  raizPublicaDelPortal: web.raizPublicaDelPortal,
  traedorDeLogo: web.imagenesExternas,
  memoriaDeLogo: web.memoriaDeImagenesDelPortal,
};

/** El portal de la empresa, con el contexto que ya resolvió la página (o `null` si todavía no lo creó). */
export function cargarElPortal(
  contexto: ContextoOperativo,
): Promise<Respuesta<PortalParaLaPantalla | null>> {
  return verElPortal(dependencias, contexto);
}

/**
 * Los bytes de la imagen GUARDADA del portal para la vista previa de esta pantalla (la ruta `/catalogo/portal/imagen/<versión>.webp`), o `null` (404 neutro). Quién y dónde lo resuelve `conLaEmpresa` (sesión, origen
 * propio y empresa elegida: nunca el navegador); el permiso de ver lo exige la consulta. Cualquier fallo es `null`. Chequeo: `test/web/portal-servidor.test.ts`.
 */
export async function cargarLaImagenDelPortal(tramoDeVersion: string): Promise<Uint8Array | null> {
  const r = await conLaEmpresa(async (contexto) => ({
    ok: true as const,
    dato: await imagenDelPortalParaAdministrar(dependencias, contexto, tramoDeVersion),
  }));
  return r.ok ? r.dato : null;
}

/**
 * La respuesta de la ruta `/catalogo/portal/imagen/<versión>.webp`: la imagen guardada (WebP validada, `nosniff`, solo para el navegador de quien la pidió) o un 404 plano para todo lo que no se sirve (sin
 * sesión, sin permiso, versión que no es la guardada, proveedor caído: no hay oráculo). Un fallo inesperado es un 500 sin detalle (puede traer datos de conexión). Chequeo: `test/web/portal-servidor.test.ts`.
 */
export async function atenderLaImagenDelPortal(tramoDeVersion: string): Promise<Response> {
  try {
    return respuestaDelLogo(await cargarLaImagenDelPortal(tramoDeVersion), true);
  } catch {
    console.error("[portal] no se pudo atender la imagen de la vista previa");
    return respuestaDeFalloDelLogo();
  }
}

/**
 * La clave de UN gesto de guardar: la fija la página al abrirse (es el `id` del portal si todavía no existe). Recargar es otro gesto; reenviar el mismo formulario es el mismo. Previene: que un doble
 * toque o un reintento por red cortada creen dos portales. Chequeo: `test/web/portal-pagina.test.ts`.
 */
export const nuevaClaveDePortal = (): string => crypto.randomUUID();

/** Un campo del formulario: su texto, o `undefined` si el formulario no lo trajo (lo ausente se conserva; lo vacío lo quita). La validez la decide `leerElPedidoDeGuardarElPortal`: acá no se interpreta. */
const campoDe = (datos: FormData, nombre: string): string | undefined => {
  const valor = datos.get(nombre);
  return typeof valor === "string" ? valor : undefined;
};

/** Tope del texto de tarjetas o zonas que acepta una acción: acota lo que se lee antes de interpretarlo (el pedido ya limita la cantidad de elementos). */
const TOPE_DE_CARACTERES_DE_UNA_LISTA = 100_000;

/**
 * Una lista (`tarjetas` o `zonas`) que el formulario manda como texto JSON: `undefined` si no vino (lo ausente se conserva), y `null` si vino y no es JSON o es enorme: `null` no es una lista, así que
 * el pedido sale inválido sin decir por qué. Solo se parsea acá; qué es una tarjeta o una zona válidas lo decide `leerElPedidoDeGuardarElPortal` y el dominio.
 */
const listaDe = (datos: FormData, nombre: string): unknown => {
  const crudo = campoDe(datos, nombre);
  if (crudo === undefined) return undefined;
  if (crudo.length > TOPE_DE_CARACTERES_DE_UNA_LISTA) return null;
  try {
    return JSON.parse(crudo) as unknown;
  } catch {
    return null;
  }
};

/** Lo que una acción devuelve: siempre vuelve a pedir la página, con éxito o sin él. */
function seQuedaEnLaPantalla<D>(respuesta: Respuesta<D>): ResultadoDeAccion {
  revalidatePath(RUTA_DEL_PORTAL);
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}

/**
 * Guarda el aspecto del portal que mandó el formulario. La clave del gesto, el portal y la versión que se vio los ligó la página; la empresa y la persona las fija el servidor. `logoVisible` llega como
 * `"true"` o `"false"`; cualquier otro valor no es un pedido.
 */
export async function guardarElAspectoDelPortal(
  ligado: Readonly<{ portalId: string; versionEsperada: number | null }>,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const logo = campoDe(datos, "logoVisible");
  const respuesta = await guardarElPortalDeLaEmpresa({
    ...ligado,
    variante: campoDe(datos, "variante"),
    lineaSuperior: campoDe(datos, "lineaSuperior"),
    titulo: campoDe(datos, "titulo"),
    colorEncabezado: campoDe(datos, "colorEncabezado"),
    colorPagina: campoDe(datos, "colorPagina"),
    colorDetras: campoDe(datos, "colorDetras"),
    logoVisible: logo === "true" ? true : logo === "false" ? false : undefined,
    imagen: campoDe(datos, "imagen"),
    logo: campoDe(datos, "logo"),
    tarjetas: listaDe(datos, "tarjetas"),
    zonas: listaDe(datos, "zonas"),
  });
  return seQuedaEnLaPantalla(respuesta);
}

/** Guarda el portal con el pedido tal como lo mandó el formulario: la empresa elegida y la persona las fija el servidor. */
export function guardarElPortalDeLaEmpresa(pedido: unknown) {
  return conLaEmpresa((contexto) => guardarElPortal(dependencias, contexto, pedido));
}
