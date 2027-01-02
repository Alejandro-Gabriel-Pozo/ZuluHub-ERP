import { liberarCobroDeTicketEnTx, type TxDeLiberarCobro } from "../modulos/abonos/publico";
import type { CuotasDeAbonoDeVentas } from "../modulos/ventas/publico";

/**
 * El adaptador que une ventas y abonos al anular un ticket: la composición es el ÚNICO lugar donde se tocan. Usa la MISMA `tx` (la `TxDeApp` compone los repositorios de los dos).
 */
const PIEZAS = ["abonos", "auditoria"] as const;

function comoTxDeAbonos(tx: object): TxDeLiberarCobro {
  for (const pieza of PIEZAS) {
    if (!Object.hasOwn(tx, pieza)) {
      throw new Error(`la transacción de ventas no trae la pieza de abonos «${pieza}»`);
    }
  }
  return tx as TxDeLiberarCobro;
}

export function crearCuotasDeAbonoDeVentas(): CuotasDeAbonoDeVentas<object> {
  return {
    anularCobroEnTx: (tx, contexto, persona, datos) =>
      liberarCobroDeTicketEnTx(comoTxDeAbonos(tx), contexto, persona, datos),
  };
}
