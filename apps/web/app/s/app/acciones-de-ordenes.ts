"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  anularLaOrdenDeLaPantalla,
  crearLaOrdenDelFormulario,
  pedirLaOrdenDeLaPantalla,
} from "../../../servidor/ordenes";
import type { OrdenCreadaParaLaPantalla } from "../../../servidor/ordenes";
import type { ResultadoDeLaOrden } from "../../../ui/plantillas/compras/ordenes/resultado-de-orden";

// Las acciones de servidor de «Órdenes de compra» (N4), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que hacen vive en
// `servidor/ordenes.ts`. «Nueva orden» lleva su clave de idempotencia en el pedido (la genera la pantalla por intento). Pedir y anular reciben el estado anterior que pasa `useActionState`; la orden la liga el
// formulario con `.bind` (Next la cifra): no viaja en un campo. La empresa y la persona no viajan: las decide el servidor. NO redirigen (un `redirect` dentro de una acción pierde el host): la pantalla navega.

export async function crearOrdenAccion(
  pedido: unknown,
): Promise<Respuesta<OrdenCreadaParaLaPantalla>> {
  return crearLaOrdenDelFormulario(pedido);
}

export async function pedirOrdenAccion(
  ordenId: string,
  previo: ResultadoDeLaOrden,
): Promise<ResultadoDeLaOrden> {
  void previo;
  return pedirLaOrdenDeLaPantalla(ordenId);
}

export async function anularOrdenAccion(
  ordenId: string,
  previo: ResultadoDeLaOrden,
  datos: FormData,
): Promise<ResultadoDeLaOrden> {
  void previo;
  return anularLaOrdenDeLaPantalla(ordenId, datos);
}
