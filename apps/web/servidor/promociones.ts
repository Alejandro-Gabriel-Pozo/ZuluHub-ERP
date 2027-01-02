import "server-only";
import { revalidatePath } from "next/cache";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../../src/capacidades/experiencia/respuesta";
import {
  cambiarElEstadoDeLaPromocion,
  crearLaPromocion,
  guardarLaPromocion,
  verLaPromocion,
  verLasPromociones,
  seccionesConServicios,
  sinServicios,
  type DependenciasDePromocionesWeb,
  type PromocionParaEditar,
  type PromocionParaLaLista,
} from "../../../src/composicion/promociones-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DE_PROMOCIONES } from "../ui/plantillas/promociones/modelo-de-lista-de-promociones";
import type { CartaParaArmar } from "../ui/plantillas/promociones/modelo-de-promocion";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";
import { cargarLaVentaRapida } from "./venta-rapida";

/**
 * «Nueva promoción» (E8-T10): lo que la pantalla ofrece y el alta. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN y DÓNDE actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida,
 * nunca los que diga el navegador) y llaman a `src/composicion/`, donde se prueba el resto. Lo que se ofrece (secciones, platos, medidas con precio y opciones) es lo MISMO que lee la venta
 * rápida de la sucursal elegida en este dispositivo: una regla, un lugar; si hay más platos que los que una carga trae, no se arma una lista que parezca completa (el genérico). Los permisos
 * (`productos.crear` y `productos.cambiar_precio`), el alcance, la perilla `conjuntos` y la validez de todo los decide `crearConjunto` dentro de su transacción: la pantalla no valida nada.
 */

const dependencias: DependenciasDePromocionesWeb = {
  casosDeUsoDeCatalogo: web.casosDeUsoDeCatalogo,
  consultasDeCatalogo: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Lo que la pantalla ofrece para armar una promoción, o el error ya traducido. */
export async function cargarParaArmarLaPromocion(
  contexto: ContextoOperativo,
): Promise<Respuesta<CartaParaArmar>> {
  const venta = await cargarLaVentaRapida(contexto);
  if (!venta.ok) return venta;
  if (venta.dato.incompleta) {
    return { ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") };
  }
  return {
    ok: true,
    dato: {
      secciones: venta.dato.secciones,
      productos: sinServicios(venta.dato.productos),
      seccionesConServicios: seccionesConServicios(venta.dato.productos),
    },
  };
}

/** Lo que devuelve la acción: el error ya traducido o que quedó guardada. */
export type ResultadoDeLaPromocion = Readonly<
  { error: ErrorPublico } | { error: null; yaExistia: boolean }
>;

/** Da de alta la promoción de la empresa elegida con el pedido de la pantalla. */
export async function darDeAltaLaPromocion(crudo: unknown): Promise<ResultadoDeLaPromocion> {
  const respuesta = await conLaEmpresa((contexto) =>
    crearLaPromocion(dependencias, contexto, crudo),
  );
  return respuesta.ok
    ? { error: null, yaExistia: respuesta.dato.yaExistia }
    : { error: respuesta.error };
}

/** Las promociones de la empresa para la lista, con el contexto que ya resolvió la página. */
export function cargarLasPromociones(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly PromocionParaLaLista[]>> {
  return verLasPromociones(dependencias, contexto);
}

/**
 * Pone la promoción en el estado pedido (desactivada o activa); se queda en la lista y la vuelve a pedir con éxito o sin él; si no sale, devuelve el error ya traducido. Repetirla no escribe de nuevo
 * (fija un estado, no alterna). El permiso (`productos.desactivar` / `productos.reactivar`) lo decide el caso de uso.
 */
export async function cambiarElEstadoDeUnaPromocion(
  promocionId: string,
  activa: boolean,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    cambiarElEstadoDeLaPromocion(dependencias, contexto, { promocionId, activa }),
  );
  revalidatePath(RUTA_DE_PROMOCIONES);
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}

/** La promoción con su contenido vigente y el número de su versión, con el contexto que ya resolvió la página. */
export function cargarLaPromocion(
  contexto: ContextoOperativo,
  promocionId: string,
): Promise<Respuesta<PromocionParaEditar>> {
  return verLaPromocion(dependencias, contexto, promocionId);
}

/** Lo que devuelve «Editar»: el error ya traducido o que quedó guardada (`yaExistia` si era un reintento). */
export type ResultadoDeEditarLaPromocion = ResultadoDeLaPromocion;

/** Guarda una versión nueva del contenido de la promoción de la empresa elegida con el pedido de la pantalla. La empresa y la persona las decide el servidor. */
export async function guardarUnaVersionDeLaPromocion(
  crudo: unknown,
): Promise<ResultadoDeEditarLaPromocion> {
  const respuesta = await conLaEmpresa((contexto) =>
    guardarLaPromocion(dependencias, contexto, crudo),
  );
  if (respuesta.ok) revalidatePath(RUTA_DE_PROMOCIONES);
  return respuesta.ok
    ? { error: null, yaExistia: respuesta.dato.yaExistia }
    : { error: respuesta.error };
}
