"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { DeudaCobradaParaLaPantalla } from "../../../../../src/composicion/cobrar-deuda-web";
import { cobrarDeudaDelCliente } from "../../../servidor/cobrar-deuda";

// La acción de servidor de «Cobrar deuda», expuesta a Next (ADR-015, punto 2). Escribe dinero: la clave de idempotencia la genera la pantalla por intento. La empresa, la persona y la sucursal no viajan.
export async function cobrarDeudaAccion(
  pedido: unknown,
): Promise<Respuesta<DeudaCobradaParaLaPantalla>> {
  return cobrarDeudaDelCliente(pedido);
}
