"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  cobrarACuentaElCliente,
  previsualizarLaCobranza,
  type CobranzaACuentaParaLaPantalla,
  type VistaPreviaParaLaPantalla,
} from "../../../servidor/cobranza-a-cuenta";

// Las acciones de servidor de «Cobrar a cuenta» (T1b-2a), expuestas a Next. Finas a propósito (ADR-015, punto 2): lo que hacen vive en `servidor/cobranza-a-cuenta.ts`. Cobrar escribe dinero: la clave
// de idempotencia la genera la pantalla por intento y la repite en cada reintento. La empresa, la persona y la sucursal no viajan; los permisos los exige el caso de uso adentro.

export async function previsualizarLaCobranzaAccion(
  pedido: unknown,
): Promise<Respuesta<VistaPreviaParaLaPantalla>> {
  return previsualizarLaCobranza(pedido);
}

export async function cobrarACuentaAccion(
  pedido: unknown,
): Promise<Respuesta<CobranzaACuentaParaLaPantalla>> {
  return cobrarACuentaElCliente(pedido);
}
