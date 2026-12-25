import { FORMA_DEL_IMPORTE } from "../../../../../src/primitivas/dinero/forma-del-importe";
import { TIPO_DE_MEDIO_CON_VUELTO, type Vuelto } from "../../../../../src/primitivas/dinero/vuelto";
import { esImporteEnCero } from "../venta/modelo-de-la-cuenta";

/** ¿Es un importe que el servidor aceptaría para UN cobro? Forma de importe y mayor que cero. */
export const esImporteValido = (importe: string): boolean =>
  FORMA_DEL_IMPORTE.test(importe) && !esImporteEnCero(importe);

/**
 * Qué filas entran en la caja y por cuánto: cada una como se escribió, salvo el efectivo, que se junta en la primera fila de efectivo con el NETO (lo entregado menos el vuelto); con neto cero no va
 * ninguna. `null` si una fila tiene un medio que el servidor no ofreció. Una sola regla para todo lo que cobra con vuelto (mostrador y «Cobrar deuda»).
 */
export function filasQueEntranEnCaja<
  P extends Readonly<{ medioId: string; importe: string }>,
  M extends Readonly<{ id: string; tipo: string }>,
>(
  pagos: readonly P[],
  medios: readonly M[],
  vuelto: Vuelto,
): readonly Readonly<{ pago: P; medio: M; monto: string }>[] | null {
  const medioDe = (pago: P) => medios.find((m) => m.id === pago.medioId);
  const primeraDeEfectivo = pagos.find((p) => medioDe(p)?.tipo === TIPO_DE_MEDIO_CON_VUELTO);
  const filas: { pago: P; medio: M; monto: string }[] = [];
  for (const pago of pagos) {
    const medio = medioDe(pago);
    if (medio === undefined) return null;
    const esEfectivo = medio.tipo === TIPO_DE_MEDIO_CON_VUELTO;
    if (esEfectivo && pago !== primeraDeEfectivo) continue;
    const monto = esEfectivo ? vuelto.netoEnEfectivo : pago.importe;
    if (!esImporteValido(monto)) continue;
    filas.push({ pago, medio, monto });
  }
  return filas;
}
