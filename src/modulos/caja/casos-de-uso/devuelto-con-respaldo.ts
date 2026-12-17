import { importeCero, sumar, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { RepositorioDeDevolucionesSinNota } from "../persistencia/repositorio-de-devoluciones-sin-nota";
import type { RepositorioDeMovimientosDeDinero } from "../persistencia/repositorio-de-movimientos-de-dinero";
import { ORIGEN_DE_LA_COBRANZA } from "./devolucion-en-tx";

/**
 * Lo ya devuelto de una cobranza CON respaldo de notas de crédito (C2 y C1; dueño y Padre, 17/12/2026): Σ de sus devoluciones vigentes (no anuladas) SIN contar las hechas por la excepción «sin nota de crédito»,
 * que no gastan el respaldo. Solo lectura, con la empresa en el filtro. Una sola regla para quien devuelve (`devolverDinero`) y para quien aplica una nota a la cuenta del cliente (Cuenta corriente, por la composición):
 * `devuelto con respaldo + asignado a cuenta ≤ acreditado en firme`. Hay que llamarla con el ticket ya tomado `FOR UPDATE`, para que nadie cambie lo devuelto entre la lectura y la decisión.
 */
export async function devueltoConRespaldoDeLaCobranza(
  tx: Readonly<{
    movimientosDeDinero: Pick<RepositorioDeMovimientosDeDinero, "deDevolucionesDeOrigen">;
    devolucionesSinNota: Pick<RepositorioDeDevolucionesSinNota, "deLasDevoluciones">;
  }>,
  empresa: EmpresaId,
  cobranzaId: string,
): Promise<Importe> {
  const hechas = (
    await tx.movimientosDeDinero.deDevolucionesDeOrigen(empresa, ORIGEN_DE_LA_COBRANZA, cobranzaId)
  ).filter((a) => !a.anulada);
  const conExcepcion = await tx.devolucionesSinNota.deLasDevoluciones(empresa, [
    ...new Set(
      hechas.flatMap((a) => (a.devuelveOrigen === null ? [] : [a.devuelveOrigen.devolucionId])),
    ),
  ]);
  let total = importeCero(ARS);
  for (const acto of hechas) {
    if (acto.devuelveOrigen !== null && conExcepcion.has(acto.devuelveOrigen.devolucionId))
      continue;
    total = sumar(total, acto.importe);
  }
  return total;
}
