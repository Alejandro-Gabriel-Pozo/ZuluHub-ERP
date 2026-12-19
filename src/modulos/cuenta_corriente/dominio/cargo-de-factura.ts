import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";

/**
 * El cargo de una FACTURA emitida a mano a un cliente en el libro de saldos (A; dueño, 18/12/2026: «Un cargo en cuenta corriente»): cada factura autorizada de origen MANUAL con cliente del directorio deja UN asiento
 * «cargo» (lo que el cliente debe) con origen la factura. El de una factura que nace de un ticket NO se hace acá: su cargo ya sale del ticket (`cargo-de-venta.ts`). Puro: sin reloj ni azar. La clave y el origen
 * salen de la factura (no del azar): un reintento repite la misma clave y el libro devuelve lo hecho.
 */
export const ORIGEN_DEL_CARGO_DE_FACTURA = "fiscal.comprobante";
export const CLASE_DEL_CARGO_DE_FACTURA = "CARGO_DE_FACTURA_A_CUENTA";

// El espacio de nombres es fijo: cambiarlo reescribiría la identidad de lo ya asentado.
const ESPACIO_DEL_CARGO_DE_FACTURA = "255d2fc7-ceaa-48e7-89e2-c1ef0305f0c3";

export const claveDelCargoDeFactura = (comprobanteId: string): string =>
  uuidV5DeLista(ESPACIO_DEL_CARGO_DE_FACTURA, [comprobanteId]);
