"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  avisarSobreLaFacturaDelFormulario,
  type AvisosParaLaPantalla,
  cargarLaFacturaDelFormulario,
  type FacturaCargadaParaLaPantalla,
} from "../../../servidor/factura-de-la-compra";

// La acción de servidor de «Cargar factura» sobre una compra ya recibida. Fina a propósito (ADR-015): la directiva tiene que ser lo primero del archivo. La clave de idempotencia viaja en el pedido; NO redirige.

export async function cargarLaFacturaDeLaCompraAccion(
  pedido: unknown,
): Promise<Respuesta<FacturaCargadaParaLaPantalla>> {
  return cargarLaFacturaDelFormulario(pedido);
}

/** Los dos avisos sobre lo escrito. Es una LECTURA: no escribe. */
export async function avisarSobreLaFacturaAccion(
  pedido: unknown,
): Promise<Respuesta<AvisosParaLaPantalla>> {
  return avisarSobreLaFacturaDelFormulario(pedido);
}
