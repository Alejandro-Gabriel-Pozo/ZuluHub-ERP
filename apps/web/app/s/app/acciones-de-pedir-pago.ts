"use server";

import {
  enviarElPedidoDelFormulario,
  actualizarElPedidoDelFormulario,
} from "../../../servidor/pedir-pago";
import type { ResultadoDePedirPago } from "../../../ui/plantillas/compras/pedidos-de-pago/FormularioDePedirPago.cliente";

// La acción de «Enviar pedido». Fina a propósito (ADR-015): la directiva tiene que ser lo primero del archivo. NO redirige.

export async function pedirPagoAccion(
  proveedorId: string,
  clave: string,
  previo: ResultadoDePedirPago,
  datos: FormData,
): Promise<ResultadoDePedirPago> {
  void previo;
  return enviarElPedidoDelFormulario(proveedorId, clave, datos);
}

export async function actualizarPedidoAccion(
  proveedorId: string,
  pedidoId: string,
  clave: string,
  previo: ResultadoDePedirPago,
  datos: FormData,
): Promise<ResultadoDePedirPago> {
  void previo;
  return actualizarElPedidoDelFormulario(proveedorId, pedidoId, clave, datos);
}
