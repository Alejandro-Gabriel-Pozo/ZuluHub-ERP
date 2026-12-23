import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos del historial de una factura (tramo 3b, Padre 17/12/2026: SOLO palabras ya aprobadas, sin título ni estados de correo). Cada uno sale del catálogo con su fuente (`ficha-de-facturas.ts`).
 * Lo que no tiene texto aprobado NO se escribe acá. Una función de texto no cruza a un componente de cliente: este bloque se arma en el servidor.
 */
export type TextosDelHistorial = Readonly<{
  pedido: string;
  pago: string;
  correccion: string;
  conciliaciones: string;
  facturaAnulada: string;
  anulado: string;
  anularPedido: string;
  cargadaPor: string;
  /** «{persona} · {cuando}». */
  quienYCuando: (persona: string, cuando: string) => string;
}>;

export function textosDelHistorial(): TextosDelHistorial {
  return {
    pedido: texto({}, "compras.orden.pedido"),
    pago: texto({}, "compras.reemplazo.pago"),
    correccion: texto({}, "stock.motivo.correccion"),
    conciliaciones: texto({}, "compras.conciliacion.conciliaciones"),
    facturaAnulada: texto({}, "compras.orden.anulada"),
    anulado: texto({}, "caja.estado.anulado"),
    anularPedido: texto({}, "roles.accion.pedidos_de_pago.anular"),
    cargadaPor: texto({}, "compras.factura.cargada_por"),
    quienYCuando: (persona, cuando) => texto({}, "cierre.cerrada_por", { persona, cuando }),
  };
}
