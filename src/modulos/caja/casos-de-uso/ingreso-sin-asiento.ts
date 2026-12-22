import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { TxDeCaja } from "./contrato";

/**
 * T1b (DEC-CCL-013; Padre, 14/12/2026): Caja no anula ni devuelve por su puerta un ingreso de dinero que respalda un asiento vigente del libro de saldos (la cobranza a cuenta de un cliente). Si lo
 * hiciera, la caja diría que la plata se fue y la cuenta del cliente seguiría mostrándola cobrada (o a su favor). Esa cobranza se anula SOLO desde Cuenta corriente, que espeja el libro y la caja en
 * la misma transacción. Lo usan `anularIngresoDeDinero`, `devolverIngresoDeDinero` y `anularDevolucion`. Sin el puerto `ingresosConAsientoVigente`, falla cerrado (excepción, nada escrito).
 * Previene: la caja y la cuenta del cliente descuadradas por anular o devolver el ingreso de una cobranza desde la pantalla de Caja.
 */
export async function exigirIngresoSinAsiento(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  ingresoId: string,
): Promise<Resultado<undefined, "INGRESO_DE_CUENTA_CORRIENTE">> {
  if (tx.ingresosConAsientoVigente === undefined) {
    throw new Error("invariante rota: falta el puerto ingresosConAsientoVigente");
  }
  const conAsiento = await tx.ingresosConAsientoVigente(contexto.empresaId, [ingresoId]);
  return conAsiento.has(ingresoId.toLowerCase())
    ? err("INGRESO_DE_CUENTA_CORRIENTE")
    : ok(undefined);
}
