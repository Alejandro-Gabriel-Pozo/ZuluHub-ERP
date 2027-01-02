import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import {
  armarDeshacerSentarReservaDeMesa,
  armarSentarReservaDeMesa,
  type SalonParaReservas,
} from "../modulos/reservas/publico";
import { liberarMesaEnTx, tomarPedidoEnTx, type ErrorDeSalon } from "../modulos/salon/publico";
import type { Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";

/**
 * «Sentar» una reserva de mesa: Reservas declara lo que necesita y acá se enchufan las piezas del salón («Tomar pedido» y «Liberar mesa»), sobre la MISMA transacción: la cuenta y la reserva cambian juntas o no cambia nada.
 */
export const SALON_PARA_RESERVAS: SalonParaReservas<TxDeApp, ErrorDeSalon> = {
  async abrirEnTx(tx, contexto, persona, pedido) {
    const r = await tomarPedidoEnTx(tx, contexto, persona, pedido);
    return r.ok ? { ok: true, valor: r.valor } : r;
  },
  liberarEnTx: (tx, contexto, persona, cuentaId) =>
    liberarMesaEnTx(tx, contexto, persona, { cuentaId }),
  // Como «Tomar pedido»: la única de la base dejó pasar a otro; al volver a correr se ve su cuenta.
  async repetirSiOtroAbrio(correr) {
    const primero = await correr();
    const r = primero as Readonly<{ ok: boolean; error?: unknown }>;
    return !r.ok && r.error === "MESA_NO_LIBRE" ? correr() : primero;
  },
};

export function crearSentarReservasDeMesa(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  const dependencias = { ...d, salon: SALON_PARA_RESERVAS };
  return {
    sentarReservaDeMesa: armarSentarReservaDeMesa(dependencias),
    deshacerSentarReservaDeMesa: armarDeshacerSentarReservaDeMesa(dependencias),
  };
}
