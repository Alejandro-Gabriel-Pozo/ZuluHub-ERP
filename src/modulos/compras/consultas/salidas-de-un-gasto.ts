import type { ContextoOperativo } from "../../../contexto/contexto";
import { err } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../persistencia/filas";
import {
  salidasDeUnGastoDentro,
  type SalidasDeUnGasto,
} from "../casos-de-uso/salidas-de-un-gasto-dentro";
import type { DependenciasDeConsultasDeCompras } from "../casos-de-uso/contrato";
import type { Lector, RDeConsulta } from "./comun";

export type {
  MarcaVigenteDeUnGasto,
  SalidaParaElegir,
  SalidasDeUnGasto,
} from "../casos-de-uso/salidas-de-un-gasto-dentro";

/**
 * Las salidas de Caja de un gasto (Compras GS-MARCA; «Esa salida ya tiene factura»): lectura con el guard `gastos.ver`. La regla (candidatas, marcas vigentes, alcance) vive en
 * `casos-de-uso/salidas-de-un-gasto-dentro.ts`: una consulta no importa el dominio (ADR-005).
 */
export function armarConsultasDeSalidasDeUnGasto(
  leer: Lector,
  salidasDeCaja: DependenciasDeConsultasDeCompras["salidasDeCaja"],
) {
  return {
    /** Ver `SalidasDeUnGasto`. `null` si el gasto no existe, es de otra empresa o no es un gasto. Pide `gastos.ver`. */
    salidasCandidatasParaUnGasto(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ comprobanteId: string }>,
    ): Promise<RDeConsulta<SalidasDeUnGasto | null>> {
      if (!esUuid(entrada.comprobanteId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      return leer(contexto, ["gastos.ver"], (tx) =>
        salidasDeUnGastoDentro(tx, contexto, salidasDeCaja, entrada.comprobanteId),
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}
