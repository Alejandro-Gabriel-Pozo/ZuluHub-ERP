"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { guardarElDestinatarioDePedidos } from "../../../servidor/destinatario-de-pedidos";

// La acción de servidor de «Elegir a quién se piden los pagos», expuesta a Next. Fina a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que hace vive
// en `servidor/destinatario-de-pedidos.ts`. Recibe el estado anterior que pasa `useActionState`; del navegador solo viene la dirección. La empresa y la persona las decide el servidor.

export async function guardarDestinatarioAccion(
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarElDestinatarioDePedidos(datos);
}
