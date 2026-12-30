import { mesaDeLaCuentaEnTx } from "../modulos/salon/publico";
import type { MesaDelTicket } from "../modulos/ventas/publico";

/** La mesa de un ticket para la ficha de ventas: la composición es el único lugar donde ventas y salón se tocan para esto. */
export function crearMesaDelTicket(): MesaDelTicket<object> {
  return {
    deLaCuentaEnTx: (tx, contexto, cuentaId) => {
      if (!Object.hasOwn(tx, "unionesYDivisiones")) {
        throw new Error("la transacción de ventas no trae la pieza del salón «unionesYDivisiones»");
      }
      return mesaDeLaCuentaEnTx(tx as Parameters<typeof mesaDeLaCuentaEnTx>[0], contexto, cuentaId);
    },
  };
}
