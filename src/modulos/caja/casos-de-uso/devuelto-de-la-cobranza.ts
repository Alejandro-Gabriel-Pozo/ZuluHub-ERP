import { importeCero, sumar, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { LecturaDeDevolucionesPorOrigen } from "../persistencia/lectura-de-devoluciones-por-origen";

export * from "../persistencia/lectura-de-devoluciones-por-origen";
import type { RepositorioDeMovimientosDeDinero } from "../persistencia/repositorio-de-movimientos-de-dinero";
import { ORIGEN_DE_LA_COBRANZA } from "./devolucion-en-tx";

/**
 * Lo ya devuelto de una cobranza: Σ de sus devoluciones vigentes (no anuladas), con y sin nota de crédito (dueño, 28/12/2026: la nota posterior documenta lo ya devuelto), y los pedidos que la componen, para la
 * auditoría. Solo lectura, con la empresa en el filtro. Una sola regla para quien devuelve (`devolverDinero`) y para quien aplica una nota a la cuenta del cliente (Cuenta corriente, por la composición).
 * Hay que llamarla con el ticket ya tomado `FOR UPDATE`, para que nadie cambie lo devuelto entre la lectura y la decisión.
 */
export async function devueltoDeLaCobranza(
  tx: Readonly<{
    movimientosDeDinero: Pick<RepositorioDeMovimientosDeDinero, "deDevolucionesDeOrigen">;
  }>,
  empresa: EmpresaId,
  cobranzaId: string,
): Promise<Readonly<{ total: Importe; devolucionIds: readonly string[] }>> {
  const hechas = (
    await tx.movimientosDeDinero.deDevolucionesDeOrigen(empresa, ORIGEN_DE_LA_COBRANZA, cobranzaId)
  ).filter((a) => !a.anulada);
  let total = importeCero(ARS);
  for (const acto of hechas) total = sumar(total, acto.importe);
  const devolucionIds = hechas.flatMap((a) =>
    a.devuelveOrigen === null ? [] : [a.devuelveOrigen.devolucionId],
  );
  return { total, devolucionIds: [...new Set(devolucionIds)] };
}

/** Lo mismo, por lote: de esas cobranzas, cuáles tienen alguna devolución vigente (para listar sin preguntar de a una). */
export function cobranzasConDevolucion(
  tx: Readonly<{ devolucionesPorOrigen: LecturaDeDevolucionesPorOrigen }>,
  empresa: EmpresaId,
  cobranzaIds: readonly string[],
): Promise<ReadonlySet<string>> {
  return tx.devolucionesPorOrigen.conDevolucionVigente(empresa, ORIGEN_DE_LA_COBRANZA, cobranzaIds);
}
