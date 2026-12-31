"use server";

import {
  anularElPedidoDesdeSuFicha,
  cerrarElPedidoDesdeSuFicha,
  enviarLosDatosDesdeSuFicha,
  reenviarElPedidoDesdeSuFicha,
  reintentarElAvisoDesdeSuFicha,
  marcarPorOtroMedioDesdeSuFicha,
} from "../../../servidor/pedidos-de-pago";
import type { ResultadoDeReenviarPedido } from "../../../ui/plantillas/compras/pedidos-de-pago/BotonDeReenviarPedido.cliente";
import type { ResultadoDeAnularPedido } from "../../../ui/plantillas/compras/pedidos-de-pago/HojaDeAnularPedido.cliente";
import type { ResultadoDeCerrarPedido } from "../../../ui/plantillas/compras/pedidos-de-pago/HojaDeCerrarPedido.cliente";

// Las acciones del detalle de un pedido de pago. Finas a propósito (ADR-015): la directiva tiene que ser lo primero del archivo.

export async function cerrarPedidoAccion(
  pedidoId: string,
  previo: ResultadoDeCerrarPedido,
  datos: FormData,
): Promise<ResultadoDeCerrarPedido> {
  void previo;
  void datos;
  return cerrarElPedidoDesdeSuFicha(pedidoId);
}

export async function anularPedidoDesdeSuFichaAccion(
  pedidoId: string,
  previo: ResultadoDeAnularPedido,
  datos: FormData,
): Promise<ResultadoDeAnularPedido> {
  void previo;
  return anularElPedidoDesdeSuFicha(pedidoId, datos);
}

export async function reenviarPedidoAccion(
  pedidoId: string,
  numeroRebotado: number,
  previo: ResultadoDeReenviarPedido,
  datos: FormData,
): Promise<ResultadoDeReenviarPedido> {
  void previo;
  void datos;
  return reenviarElPedidoDesdeSuFicha(pedidoId, numeroRebotado);
}

export async function enviarDatosDeTransferenciaAccion(
  pedidoId: string,
  previo: ResultadoDeReenviarPedido,
  datos: FormData,
): Promise<ResultadoDeReenviarPedido> {
  void previo;
  void datos;
  return enviarLosDatosDesdeSuFicha(pedidoId);
}

export async function reintentarAvisoAccion(
  pedidoId: string,
  avisoId: string,
  previo: ResultadoDeReenviarPedido,
  datos: FormData,
): Promise<ResultadoDeReenviarPedido> {
  void previo;
  void datos;
  return reintentarElAvisoDesdeSuFicha(pedidoId, avisoId);
}

export async function marcarPorOtroMedioAccion(
  pedidoId: string,
  previo: ResultadoDeReenviarPedido,
  datos: FormData,
): Promise<ResultadoDeReenviarPedido> {
  void previo;
  void datos;
  return marcarPorOtroMedioDesdeSuFicha(pedidoId);
}
