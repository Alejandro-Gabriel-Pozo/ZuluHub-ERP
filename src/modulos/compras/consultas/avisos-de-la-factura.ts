import { err } from "../../../primitivas/resultado/resultado";
import {
  avisosAlCargarLaFacturaDentro,
  type AvisosDeLaFactura,
  type EntradaDeAvisosDeLaFactura,
} from "../casos-de-uso/lectura-de-avisos-de-la-factura";
import { esUuid } from "../persistencia/filas";
import { type Lector, type RDeConsulta } from "./comun";

export type { AvisosDeLaFactura };

export function armarConsultasDeAvisosDeLaFactura(leer: Lector) {
  return {
    /** Los avisos de la factura que se está cargando (DEC-COM-212). Acción `comprobantes_de_proveedor.registrar` (la de cargarla). No escribe ni frena. Ver `avisosAlCargarLaFacturaDentro`. */
    avisosAlCargarLaFactura(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDeAvisosDeLaFactura,
    ): Promise<RDeConsulta<AvisosDeLaFactura | null>> {
      if (!esUuid(entrada.recepcionId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      return leer(contexto, ["comprobantes_de_proveedor.registrar"], (tx) =>
        avisosAlCargarLaFacturaDentro(tx, contexto, entrada),
      );
    },
  };
}
