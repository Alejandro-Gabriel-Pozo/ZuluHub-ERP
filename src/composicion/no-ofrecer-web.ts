import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeCatalogo, ConsultasDeCatalogo } from "../modulos/catalogo/publico";
import { err } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import { leerElPedidoDeNoOfrecer } from "./entradas-de-no-ofrecer";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";

/**
 * «No ofrecer hoy» de la web (dueño, 12/12/2026; maqueta aprobada `maqueta-ocultar-orden` v6, pantalla de una sección): saca un producto (o los miembros de una familia) de la carta pública y del QR de UN local,
 * y lo vuelve a ofrecer. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next (igual que `ocultar-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/no-ofrecer-web.test.ts` y `src/composicion/no-ofrecer-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta.** Ver pide `vidrieras.ver`; escribir, `vidrieras.marcar_disponibilidad`. Acá no se decide ningún permiso.
 *  - **El local lo pone el servidor.** El pedido no trae sucursal: llega la sucursal con la que la sesión trabaja. Sin sucursal (nada elegido) cierra con el genérico: nunca se asume «todas» ni «toda la empresa».
 *  - **Repetir no duplica ni deshace.** El pedido fija un ESTADO (`fuera: true|false`), no alterna: el doble toque es una sola escritura por producto y una sola auditoría (`yaEstaba`).
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un rechazo de negocio sale como el genérico, un fallo inesperado sin detalle y con referencia.
 */

export type DependenciasDeNoOfrecerWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeCatalogo, "noOfrecerHoy">;
  consultas: () => Pick<ConsultasDeCatalogo, "productosFueraDeLaCarta">;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO: ErrorPublico = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** Lo que devuelve «No ofrecer hoy»: cuántos productos cambiaron y si ya estaba así en todos. */
export type ResultadoDeNoOfrecer = Readonly<{ yaEstaba: boolean; cambiados: number }>;

/**
 * Los productos hoy fuera de la carta en el local `sucursalId`. Es una LECTURA. Sin local no se lee nada: la lista sale vacía y la pantalla ofrece el botón apagado (nunca se asume «todas»). Si no se puede
 * leer (módulo sin activar, sin `vidrieras.ver`, falla), sale el error: la pantalla sigue sin los botones (cierra ante la duda).
 */
export async function verLosProductosFueraDeLaCarta(
  d: DependenciasDeNoOfrecerWeb,
  contexto: ContextoOperativo,
  sucursalId: string | null,
): Promise<Respuesta<readonly string[]>> {
  if (sucursalId === null) return { ok: true, dato: [] };
  try {
    const hecho = await d.consultas().productosFueraDeLaCarta(contexto, { sucursalId });
    return aRespuesta(
      hecho.ok ? hecho : err(traducirErrorDeCatalogo(hecho.error)),
      d.respuesta,
      (filas) => filas.map((f) => f.productoId),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** «No ofrecer hoy» (`fuera: true`) o «Volver a ofrecer» (`fuera: false`) un producto o una familia en el local `sucursalId` (la de la sesión). */
export async function noOfrecerHoyUnRenglon(
  d: DependenciasDeNoOfrecerWeb,
  contexto: ContextoOperativo,
  sucursalId: string | null,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeNoOfrecer>> {
  const pedido = leerElPedidoDeNoOfrecer(crudo);
  if (!pedido.ok || sucursalId === null) return { ok: false, error: GENERICO };
  try {
    const hecho = await d.casosDeUso().noOfrecerHoy(contexto, {
      renglon: pedido.valor.renglon,
      alcance: { tipo: "SUCURSAL", sucursalId },
      fuera: pedido.valor.fuera,
    });
    return aRespuesta(
      hecho.ok ? hecho : err(traducirErrorDeCatalogo(hecho.error)),
      d.respuesta,
      (salida) => ({ yaEstaba: salida.yaEstaba, cambiados: salida.cambiados }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
