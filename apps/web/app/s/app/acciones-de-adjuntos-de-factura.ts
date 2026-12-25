"use server";

import {
  anularElAdjuntoDesdeLaPantalla,
  confirmarSubidaDeAdjuntoDesdeLaPantalla,
  pedirSubidaDeAdjuntoDesdeLaPantalla,
  urlDeDescargaDelAdjunto,
} from "../../../servidor/adjuntos-de-factura";
import type { ResultadoDeHoja } from "../../../ui/patrones/HojaDeAccionConMotivo.cliente";

// Las acciones de la sección «Adjuntos» de una factura. Finas a propósito (ADR-015): la directiva tiene que ser lo primero del archivo. NO redirigen.

export async function pedirSubidaDeAdjuntoAccion(comprobanteId: string, entrada: unknown) {
  return pedirSubidaDeAdjuntoDesdeLaPantalla(comprobanteId, entrada);
}

export async function confirmarSubidaDeAdjuntoAccion(entrada: unknown) {
  return confirmarSubidaDeAdjuntoDesdeLaPantalla(entrada);
}

export async function descargarAdjuntoAccion(adjuntoId: string) {
  return urlDeDescargaDelAdjunto(adjuntoId);
}

export async function anularAdjuntoAccion(
  comprobanteId: string,
  adjuntoId: string,
  previo: ResultadoDeHoja,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  void previo;
  return anularElAdjuntoDesdeLaPantalla(comprobanteId, adjuntoId, datos);
}
