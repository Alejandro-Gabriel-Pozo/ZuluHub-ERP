import type { ContextoOperativo } from "../../../contexto/contexto";
import { estadoDePagoDeLaLinea } from "../dominio/aviso-de-cambio";
import { leerImporte, textoDeImporte } from "../dominio/decimal";
import type { LineaDePedido } from "../persistencia/pedidos-guardados";
import type { DependenciasDeConsultasDeCompras, TxDeConsultasDeCompras } from "./contrato";

/** Lo pagado y lo que falta de lo pedido de una factura (texto decimal). */
export type PagoDeLaLinea = Readonly<{ pagado: string; pendiente: string }>;

/** Cuántas facturas del pedido están pagadas; `null` si de alguna no se puede decir. */
export function cuantasPagadas(
  pagos: readonly (PagoDeLaLinea | null)[],
): Readonly<{ n: number; total: number }> | null {
  if (pagos.some((p) => p === null)) return null;
  return {
    n: pagos.filter((p) => leerImporte(p?.pendiente ?? "") === 0n).length,
    total: pagos.length,
  };
}

/** Por factura del pedido, lo pagado y lo que falta, con la deuda de HOY. Sin poder leer la deuda, `null`: no se muestra nada (nunca «pagado» por no haber podido leer). */
export async function pagosDeLasLineas(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
  proveedorId: string,
  lineas: readonly LineaDePedido[],
): Promise<ReadonlyMap<string, PagoDeLaLinea> | null> {
  const { empresaId } = contexto;
  const abiertos = await libro.cargosAbiertosDelProveedor(tx, contexto, { proveedorId });
  if (!abiertos.ok) return null;
  const pendientes = new Map(
    abiertos.valor.map((a) => [a.comprobanteId, leerImporte(a.pendiente) ?? 0n]),
  );
  const salida = new Map<string, PagoDeLaLinea>();
  for (const linea of lineas) {
    const c = await tx.comprobantesDeProveedor.obtener(empresaId, linea.comprobanteId);
    if (c === null) continue;
    const pago = await tx.pagosDeProveedor.vigenteDe(empresaId, linea.comprobanteId);
    const estado = estadoDePagoDeLaLinea({
      pedido: leerImporte(linea.importe) ?? 0n,
      anulada: c.estado === "ANULADO",
      pago: pago === null ? null : { id: pago.id, esDelPedido: true },
      acreditado:
        leerImporte(await tx.notasDeCredito.acreditadoDe(empresaId, linea.comprobanteId)) ?? 0n,
      pendiente: pendientes.get(linea.comprobanteId) ?? 0n,
    });
    if (estado === null) continue;
    salida.set(linea.comprobanteId, {
      pagado: textoDeImporte(estado.pagado),
      pendiente: textoDeImporte(estado.pendiente),
    });
  }
  return salida;
}
