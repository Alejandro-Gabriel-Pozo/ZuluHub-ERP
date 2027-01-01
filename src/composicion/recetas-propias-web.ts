import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeStock } from "../modulos/stock/publico";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { identificador } from "./entradas-de-facturacion-lectura";
import { aEntradaDeGuardarReceta, leerElPedidoDeReceta } from "./entradas-de-recetas";
import { traducirErrorDeReceta } from "./errores-de-recetas";
import type { RecetaGuardada } from "./recetas-web";

/**
 * Guardar la receta PROPIA de una sucursal y volver a la central (receta propia por sucursal, CYN 74): lo fino sobre `guardarComposicionPropia` y `volverALaCentral`. La sucursal y la versión de la
 * central que la persona vio las pone el servidor fino (la sucursal, la elegida y validada contra el alcance; nunca el navegador); quién puede guardar, la sucursal en su alcance, el módulo apagado
 * y cada dato lo decide el caso de uso dentro de su transacción. Repetir no duplica: el mismo contenido es `yaExistia`; volver dos veces es `yaEstaba`. Todo resultado sale por el camino común.
 */
export type DependenciasDeRecetasPropiasWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeStock, "guardarComposicionPropia" | "volverALaCentral">;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = errorDeCodigo("RECETA_ACCION_NO_PERMITIDA");

/** Guarda la propia como versión nueva de la sucursal, o dice que ya estaba. `crudo` es el pedido armado por el servidor fino (`leerElPedidoDeReceta`). */
export async function guardarLaRecetaPropia(
  d: DependenciasDeRecetasPropiasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  donde: Readonly<{ sucursalId: string; origenNumero: number }>,
): Promise<Respuesta<RecetaGuardada>> {
  const leido = leerElPedidoDeReceta(crudo);
  if (!leido.ok) return { ok: false, error: GENERICO };
  const entrada = aEntradaDeGuardarReceta(leido.valor);
  if (entrada === null) return { ok: false, error: GENERICO };
  try {
    const guardada = await d.casosDeUso().guardarComposicionPropia(contexto, {
      ...entrada,
      sucursalId: donde.sucursalId,
      origenNumero: donde.origenNumero,
    });
    return aRespuesta(
      guardada.ok
        ? guardada
        : errDelRechazo(d.respuesta, "recetas", guardada.error, traducirErrorDeReceta),
      d.respuesta,
      (valor) => ({
        productoId: entrada.productoId,
        version: valor.version,
        yaExistia: valor.yaExistia,
      }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** La sucursal vuelve a usar la receta de la central (el historial de propias queda). */
export async function volverALaCentralDeLaReceta(
  d: DependenciasDeRecetasPropiasWeb,
  contexto: ContextoOperativo,
  entrada: Readonly<{ productoId: string; sucursalId: string; versionEsperada: number }>,
): Promise<Respuesta<Readonly<{ productoId: string }>>> {
  if (
    !identificador.safeParse(entrada.productoId).success ||
    !identificador.safeParse(entrada.sucursalId).success ||
    !Number.isSafeInteger(entrada.versionEsperada)
  ) {
    return { ok: false, error: GENERICO };
  }
  try {
    const vuelta = await d.casosDeUso().volverALaCentral(contexto, entrada);
    return aRespuesta(
      vuelta.ok
        ? vuelta
        : errDelRechazo(d.respuesta, "recetas", vuelta.error, traducirErrorDeReceta),
      d.respuesta,
      () => ({ productoId: entrada.productoId }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
