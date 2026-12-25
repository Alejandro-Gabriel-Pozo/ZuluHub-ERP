import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Importe } from "../../../primitivas/dinero/importe";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { TxDeSaldos } from "../../saldos_de_partes/publico";
import { repartirLaCobranza } from "../dominio/cobranza-a-cuenta";
import { cargosParaElReparto, type AlcanceDeLaDeuda } from "./cargos-para-el-reparto";
import type { TxDeCuentaCorriente } from "./contrato";

/**
 * Cómo se reparte un cobro entre la deuda de un cliente HOY: la lectura de los cargos, el reparto y, cobrando solo lo visible, el tope. LA ÚNICA para el cobro y para la vista previa: lo que se ve
 * antes de confirmar es lo que se cobra.
 */
export async function repartoDeLaDeuda(
  tx: TxDeCuentaCorriente & TxDeSaldos,
  contexto: ContextoOperativo,
  clienteId: string,
  total: Importe,
  primero: readonly string[],
  alcanceDeLaDeuda: AlcanceDeLaDeuda,
) {
  const leidos = await cargosParaElReparto(tx, contexto, clienteId, alcanceDeLaDeuda);
  if (!leidos.ok) return leidos;
  const reparto = repartirLaCobranza(total, leidos.valor.cargos, primero);
  if (!reparto.ok) return reparto;
  if (alcanceDeLaDeuda === "SOLO_LO_VISIBLE" && reparto.valor.excedente.unidades > 0n) {
    return err("IMPORTE_SUPERA_LO_ADEUDADO" as const);
  }
  return ok({ ...reparto.valor, distribuciones: leidos.valor.distribuciones });
}
