import type { ContextoOperativo } from "../contexto/contexto";
import { ORIGEN_DEL_CARGO_DE_FACTURA } from "../modulos/cuenta_corriente/publico";
import { comprobantesDeLaEstadiaEnTx } from "../modulos/reservas/publico";
import { importeDesdeTexto, restar, type Importe } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { TxDeApp } from "./conexiones";

/**
 * Las facturas de una estadía que quedaron A CUENTA y todavía deben algo. Lectura dentro de la transacción de quien llama, sin guard (el permiso y la sucursal los exige la composición) y siempre por empresa.
 * Cuáles suman deuda lo dice la MISMA lectura que usa el cobro (`facturas-en-cuenta.ts`): lo que ahí no se le descuenta al huésped, acá no figura como deuda de otro. El pendiente sale del libro; mientras la
 * factura todavía no se cargó, es lo que quedó a cuenta menos sus notas de crédito.
 */
export type FacturaACuentaDeLaEstadia = Readonly<{
  comprobanteId: string;
  /** El cliente del directorio que la debe. */
  clienteId: string | null;
  pendiente: Importe;
}>;

export async function facturasACuentaPendientesEnTx(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<readonly FacturaACuentaDeLaEstadia[]> {
  const facturas = await tx.facturasEnCuenta.lasQueSumanDeuda(
    contexto,
    await comprobantesDeLaEstadiaEnTx(tx, contexto, estadiaId),
  );
  const saldado = await tx.saldadoDeCargos.deLosCargos(
    contexto.empresaId,
    ORIGEN_DEL_CARGO_DE_FACTURA,
    facturas.map((f) => f.comprobanteId),
  );
  return facturas.flatMap(({ comprobanteId, clienteId, aCuenta, acreditado }) => {
    const pendiente =
      saldado.get(comprobanteId)?.pendiente ??
      restar(importeDesdeTexto(ARS, aCuenta), importeDesdeTexto(ARS, acreditado));
    return pendiente.unidades > 0n ? [{ comprobanteId, clienteId, pendiente }] : [];
  });
}
