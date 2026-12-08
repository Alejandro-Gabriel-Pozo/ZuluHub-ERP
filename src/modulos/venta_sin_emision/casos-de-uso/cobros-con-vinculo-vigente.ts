import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { TxDeVentaSinEmision } from "./contrato";

/**
 * Qué cobros de caja tienen un vínculo vigente con un comprobante de venta cargado (solo lectura; CVC-4a). Caja lo usa, sobre su misma transacción, para no anular un cobro que sigue vinculado: primero se
 * desvincula (decisión del dueño, 08/12/2026). Devuelve los identificadores en minúscula; uno que no es un identificador o de otra empresa no figura.
 */
export async function cobrosConVinculoVigente(
  tx: Pick<TxDeVentaSinEmision, "vinculosDeCobros">,
  empresaId: EmpresaId,
  cobroIds: readonly string[],
): Promise<ReadonlySet<string>> {
  return tx.vinculosDeCobros.cobrosConVinculoVigente(empresaId, cobroIds);
}
