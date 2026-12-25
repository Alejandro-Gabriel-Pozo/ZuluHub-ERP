"use server";

import { anularElPedidoDelFormulario } from "../../../servidor/anular-pedido-de-pago";
import type { ResultadoDeAnularPedido } from "../../../ui/plantillas/compras/pedidos-de-pago/HojaDeAnularPedido.cliente";

// La acción de «Anular» un pedido de pago. Fina a propósito (ADR-015): la directiva tiene que ser lo primero del archivo. NO redirige.

export async function anularPedidoAccion(
  comprobanteId: string,
  pedidoId: string,
  previo: ResultadoDeAnularPedido,
  datos: FormData,
): Promise<ResultadoDeAnularPedido> {
  void previo;
  return anularElPedidoDelFormulario(comprobanteId, pedidoId, datos);
}
