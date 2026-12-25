import { createHash } from "node:crypto";

/**
 * La huella de una anulación de ticket (E4 §3.8): sha256 (hex) de lo que pidió quien anula (el ticket, el ejemplar que vio, el id del
 * ejemplar nuevo y el motivo ya canónico). La clave de idempotencia con la misma huella devuelve lo hecho; con otra huella es
 * `CLAVE_REUTILIZADA`. Determinista y sin depender del orden de los campos. Puro: sin reloj ni azar.
 */
export type PedidoDeAnulacion = Readonly<{
  ticketId: string;
  ejemplarBaseId: string;
  ejemplarNuevoId: string;
  motivo: string;
  /** La caja de donde sale la devolución al anular un ticket COBRADO. Ausente en el resto: la huella es la de siempre, así una clave usada antes de VFCP-9 sigue dando la misma. Las líneas NO entran: las calcula el servidor. */
  cajaId?: string | undefined;
  /** DEC-VEN-120: de qué par (medio, cuenta) a cuál se devuelve. Solo entra si cambia algo: sin cambios la huella es la de siempre. El orden y los cambios que no cambian nada no cuentan. */
  cambiosDeMedio?: readonly CambioPedido[] | undefined;
}>;

type ParPedido = Readonly<{ medioDePagoId: string; cuentaDeCobroId: string | null }>;
type CambioPedido = Readonly<{ de: ParPedido; a: ParPedido }>;

const par = (p: ParPedido) => [p.medioDePagoId, p.cuentaDeCobroId];

export function huellaDeAnulacion(pedido: PedidoDeAnulacion): string {
  const campos = [pedido.ticketId, pedido.ejemplarBaseId, pedido.ejemplarNuevoId, pedido.motivo];
  const conCaja = pedido.cajaId === undefined ? campos : [...campos, pedido.cajaId];
  const cambios = (pedido.cambiosDeMedio ?? [])
    .map((c) => [par(c.de), par(c.a)] as const)
    .filter(([de, a]) => JSON.stringify(de) !== JSON.stringify(a))
    .map((c) => JSON.stringify(c))
    .sort();
  return createHash("sha256")
    .update(JSON.stringify(cambios.length === 0 ? conCaja : [...conCaja, cambios]))
    .digest("hex");
}
