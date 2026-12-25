import {
  anularConsumoEnTx,
  cargarConsumoEnTx,
  prepararConsumoEnTx,
  type ErrorDelConsumo,
  type TxDeConsumo,
} from "../modulos/reservas/publico";
import type {
  CuentaDeEstadiaDeVentas,
  ErrorDelCargoALaHabitacion,
} from "../modulos/ventas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../puertos/transacciones";

/**
 * El adaptador que une ventas y la cuenta de la estadía (DEC-RES-101): la composición es el ÚNICO lugar donde se tocan `ventas` y `reservas`. Llama a `reservas` con la MISMA `tx` (la `TxDeApp`
 * compone los repositorios de los dos), así el ticket y su cargo son todo o nada.
 */
const PIEZAS = ["estadias", "cuentasDeEstadia", "partes", "auditoria", "autorizacion"] as const;

function comoTxDeConsumo(tx: object): TxDeConsumo {
  for (const pieza of PIEZAS) {
    if (!Object.hasOwn(tx, pieza)) {
      throw new Error(`la transacción de ventas no trae la pieza de la estadía «${pieza}»`);
    }
  }
  return tx as TxDeConsumo;
}

function traducido<T>(
  r: Resultado<T, ErrorDelConsumo | ErrorDePersistencia>,
): Resultado<T, ErrorDelCargoALaHabitacion> {
  if (r.ok) return ok(r.valor);
  // Un fallo de la base se tira como está: la transacción lo revierte y lo trata como cualquier otro.
  if (typeof r.error !== "string") throw r.error;
  return err(r.error === "CUENTA_CERRADA" ? "CARGO_A_HABITACION_RECHAZADO" : r.error);
}

export function crearCuentaDeEstadiaDeVentas(): CuentaDeEstadiaDeVentas<object> {
  return {
    prepararEnTx: async (tx, contexto, persona, entrada) =>
      traducido(await prepararConsumoEnTx(comoTxDeConsumo(tx), contexto, persona, entrada)),
    cargarEnTx: async (tx, contexto, persona, entrada) =>
      traducido(await cargarConsumoEnTx(comoTxDeConsumo(tx), contexto, persona, entrada)),
    anularEnTx: async (tx, contexto, persona, entrada) =>
      traducido(await anularConsumoEnTx(comoTxDeConsumo(tx), contexto, persona, entrada)),
  };
}
