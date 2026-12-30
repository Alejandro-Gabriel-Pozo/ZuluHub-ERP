import { condicionDeVentaDelPedido } from "./condicion-de-venta";
import type { ClienteEscrito } from "./eleccion-de-emision";
import { receptorDe, type PedidoDeEmision } from "./pedido-de-emision";

/**
 * El pedido de facturar un ticket: SOLO el ticket, el punto de venta, el receptor y la condición de venta tildada (DEC-FIS-045, en el orden de RCEL). Los renglones, los importes y la sucursal no viajan:
 * el servidor los toma del ticket guardado (el navegador no puede cambiarlos). La clave de idempotencia la pone el intento
 * (`useEnvioDeLaEmision`); la empresa y quién actúa los decide el servidor. Previene: mandar al servidor algo distinto de lo que la persona
 * vio en «Revisar». Chequeo: `test/web/emitir-ticket-modelo.test.ts`.
 */
export type PedidoDeEmisionDeUnTicket = Readonly<{
  ticketId: string;
  puntoDeVentaId: string;
  receptor: PedidoDeEmision["receptor"];
  condicionDeVenta: readonly string[];
  /** Se confirmó sacar al cliente que la factura proponía. */
  sinElClientePropuesto?: true;
}>;

export function armarElPedidoDelTicket(
  cliente: ClienteEscrito,
  ticketId: string,
  puntoDeVentaId: string,
  condicionDeVenta: readonly string[],
): PedidoDeEmisionDeUnTicket {
  return {
    ticketId,
    puntoDeVentaId,
    receptor: receptorDe(cliente),
    condicionDeVenta: condicionDeVentaDelPedido(condicionDeVenta),
  };
}
