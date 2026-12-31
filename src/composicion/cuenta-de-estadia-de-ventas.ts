import {
  anularConsumoEnTx,
  cargarConsumoEnTx,
  habitacionDeLaEstadiaEnTx,
  prepararConsumoEnTx,
  type ErrorDelConsumo,
  type TxDeConsumo,
} from "../modulos/reservas/publico";
import type {
  CuentaDeEstadiaDeVentas,
  ErrorDelCargoALaHabitacion,
  HabitacionDelTicket,
} from "../modulos/ventas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../puertos/transacciones";

/**
 * El adaptador que une ventas y la cuenta de la estadía (DEC-RES-101): la composición es el ÚNICO lugar donde se tocan `ventas` y `reservas`. Llama a `reservas` con la MISMA `tx` (la `TxDeApp`
 * compone los repositorios de los dos), así el ticket y su cargo son todo o nada.
 */
const PIEZAS = [
  "estadias",
  "cuentasDeEstadia",
  "facturacionDeEstadia",
  "partes",
  "auditoria",
  "autorizacion",
] as const;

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
): Resultado<T, ErrorDelCargoALaHabitacion | ErrorDePersistencia> {
  if (r.ok) return ok(r.valor);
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

/** La habitación de un ticket cargado, para su papel. */
export function crearHabitacionDelTicket(): HabitacionDelTicket<object> {
  return {
    datosEnTx: (tx, contexto, estadiaId) => {
      if (!Object.hasOwn(tx, "estadias")) {
        throw new Error("la transacción de ventas no trae la pieza de la estadía «estadias»");
      }
      return habitacionDeLaEstadiaEnTx(tx as TxDeConsumo, contexto, estadiaId);
    },
  };
}
