import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";

/**
 * El cargo de una factura CARGADA A MANO «a cuenta» en el libro de saldos (0242; dueño: «Un cargo en cuenta corriente», y las facturas a los organismos «se cargan a mano»): el mismo cargo que deja una factura
 * emitida por el sistema, con origen el comprobante cargado. La clave sale del comprobante (no del azar): un reintento repite la misma y el libro devuelve lo hecho. Puro.
 */
export const ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO = "ventas_cargadas.comprobante";
/** El detalle del asiento espejo al anular o corregir el comprobante. */
export const DETALLE_DE_LA_ANULACION_DEL_CARGO_DE_COMPROBANTE_CARGADO =
  "ANULACION-DE-COMPROBANTE-CARGADO";

// Los espacios de nombres son fijos: cambiarlos reescribiría la identidad de lo ya asentado.
const ESPACIO_DEL_CARGO = "6a4f0c1e-3b7a-4d2e-9a55-0c1b7e2f9d11";
const ESPACIO_DE_LA_ANULACION = "b2d9e7a4-5c13-4f8b-8e21-7a90d4c3f605";

export const claveDelCargoDeComprobanteCargado = (comprobanteId: string): string =>
  uuidV5DeLista(ESPACIO_DEL_CARGO, [comprobanteId]);
export const claveDeLaAnulacionDelCargoDeComprobanteCargado = (comprobanteId: string): string =>
  uuidV5DeLista(ESPACIO_DE_LA_ANULACION, [comprobanteId]);
