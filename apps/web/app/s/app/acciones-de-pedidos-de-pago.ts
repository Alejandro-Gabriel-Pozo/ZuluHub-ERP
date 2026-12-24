"use server";

import {
  anularElPedidoDesdeSuFicha,
  cerrarElPedidoDesdeSuFicha,
} from "../../../servidor/pedidos-de-pago";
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
