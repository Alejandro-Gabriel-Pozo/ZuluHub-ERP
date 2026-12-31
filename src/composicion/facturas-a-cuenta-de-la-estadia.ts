import type { ContextoOperativo } from "../contexto/contexto";
import { ORIGEN_DEL_CARGO_DE_FACTURA } from "../modulos/cuenta_corriente/publico";
import { comprobantesDeLaEstadiaEnTx } from "../modulos/reservas/publico";
import type { Importe } from "../primitivas/dinero/importe";
import type { TxDeApp } from "./conexiones";

/**
 * Las facturas de una estadía que quedaron A CUENTA y todavía deben algo. Lectura dentro de la transacción de quien llama, sin guard (el permiso y la sucursal los exige la composición) y siempre por empresa.
 * El pendiente sale del libro; mientras la factura todavía no se cargó (sin autorizar, o el trabajo sin correr) cuenta ENTERA: ante la duda, sigue debiendo.
 */
export type FacturaACuentaDeLaEstadia = Readonly<{
  comprobanteId: string;
  /** El cliente del directorio que la debe; `null` si se emitió sin elegirlo. */
  clienteId: string | null;
  pendiente: Importe;
}>;

export async function facturasACuentaPendientesEnTx(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<readonly FacturaACuentaDeLaEstadia[]> {
  const ids = await comprobantesDeLaEstadiaEnTx(tx, contexto, estadiaId);
  const saldado = await tx.saldadoDeCargos.deLosCargos(
    contexto.empresaId,
    ORIGEN_DEL_CARGO_DE_FACTURA,
    ids,
  );
  const pendientes: FacturaACuentaDeLaEstadia[] = [];
  // De a una: la transacción no admite consultas a la vez.
  for (const id of ids) {
    const factura = await tx.lecturasDeFacturasParaCargar.deLaFactura(contexto.empresaId, id);
    if (factura === null || factura.aCuenta === null) continue;
    const pendiente = saldado.get(id)?.pendiente ?? factura.aCuenta;
    if (pendiente.unidades > 0n) {
      pendientes.push({ comprobanteId: id, clienteId: factura.clienteId, pendiente });
    }
  }
  return pendientes;
}
