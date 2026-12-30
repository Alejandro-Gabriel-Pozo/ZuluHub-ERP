import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { MOTIVOS_DEL_ENVIO } from "../dominio/motivos-del-envio";
import { esClasePagable } from "../dominio/pago";
import type { TxDeCompras, TxDeConsultasDeCompras } from "./contrato";

/** Las facturas que admite un pedido (lo mismo que el CHECK `pedido_factura_numero_ck` de 0196). */
export const MAXIMO_DE_FACTURAS_DEL_PEDIDO = 200;

/**
 * Si una factura se puede PEDIR (sin mirar cuánto se debe): no anulada, de una clase pagable, sin pago vigente y sin otro pedido abierto (DEC-COM-197: se anula para volver a pedir; uno cerrado a mano no lo impide, DEC-COM-264). La usan el envío (bajo el bloqueo
 * de la factura) y la lista de la pantalla: una regla, un lugar. Previene: ofrecer en la pantalla algo que el envío rechaza.
 */
export async function sePuedePedir(
  tx: Pick<
    TxDeCompras | TxDeConsultasDeCompras,
    "pagosDeProveedor" | "pedidosDePago" | "cierresDePedido"
  >,
  empresaId: EmpresaId,
  comprobante: Readonly<{
    id: string;
    estado: string;
    clase: Parameters<typeof esClasePagable>[0];
  }>,
  /** El pedido que se está reemplazando (actualizar el importe): el suyo no lo impide. */
  reemplaza?: string,
): Promise<boolean> {
  if (comprobante.estado === "ANULADO" || !esClasePagable(comprobante.clase)) return false;
  if ((await tx.pagosDeProveedor.vigenteDe(empresaId, comprobante.id)) !== null) return false;
  const pedido = await tx.pedidosDePago.pedidoVigenteDeLaFactura(empresaId, comprobante.id);
  return (
    pedido === null ||
    pedido === reemplaza ||
    (await tx.cierresDePedido.de(empresaId, pedido)) !== null
  );
}

/** Si el correo del pedido no salió porque después se pagó algo: solo entonces se puede actualizar el importe (DEC-COM-282). Una regla, un lugar. */
export async function sePuedeActualizar(
  tx: Pick<TxDeCompras | TxDeConsultasDeCompras, "pedidosDePago">,
  empresaId: EmpresaId,
  pedidoId: string,
): Promise<boolean> {
  const envios = await tx.pedidosDePago.enviosDe(empresaId, pedidoId);
  const ultimo = envios.at(-1);
  return (
    !envios.some((e) => e.resultado === "ENVIADO") &&
    ultimo?.resultado === "FALLO_DEFINITIVO" &&
    ultimo.motivo === MOTIVOS_DEL_ENVIO.DEUDA_CAMBIADA
  );
}
