import {
  crearCasosDeUsoDeVentaSinEmision,
  crearConsultasDeVentaSinEmision,
} from "../modulos/venta_sin_emision/publico";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeVentaSinEmision({ conexiones, reglas }: BaseDeWeb) {
  return {
    /**
     * «Comprobantes de venta cargados» (CVC): los casos de uso del módulo, cada uno con SU acción de `ventas_cargadas` (guard primero). El módulo no importa fiscal: lo que necesita de fiscal (los puntos del
     * sistema, las letras del emisor, el tope y los emisores) llega en la transacción por `venta-sin-emision-en-tx.ts`, sobre la misma conexión.
     */
    casosDeUsoDeVentaSinEmision: perezoso(() =>
      crearCasosDeUsoDeVentaSinEmision({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    consultasDeVentaSinEmision: perezoso(() =>
      crearConsultasDeVentaSinEmision({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
