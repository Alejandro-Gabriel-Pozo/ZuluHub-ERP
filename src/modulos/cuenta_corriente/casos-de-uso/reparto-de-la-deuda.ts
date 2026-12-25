import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, type Importe, type ImporteJson } from "../../../primitivas/dinero/importe";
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

/** El reparto tal como se mostró antes de confirmar. */
export type RepartoEsperado = readonly Readonly<{ cargoId: string; importe: ImporteJson }>[];

/** ¿El reparto que se va a escribir es el que se mostró? Mismos cargos y mismos centavos, sin importar el orden. */
export function esLoQueSeMostro(
  imputaciones: readonly Readonly<{ cargoId: string; importe: Importe }>[],
  esperado: RepartoEsperado,
): boolean {
  const mostrado = new Map(
    esperado.map((e) => [e.cargoId, `${e.importe.moneda} ${e.importe.monto}`]),
  );
  return (
    mostrado.size === esperado.length &&
    mostrado.size === imputaciones.length &&
    imputaciones.every((i) => {
      const enJson = importeAJson(i.importe);
      return mostrado.get(i.cargoId) === `${enJson.moneda} ${enJson.monto}`;
    })
  );
}
