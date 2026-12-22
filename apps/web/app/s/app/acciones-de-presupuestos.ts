"use server";

import {
  anularDesdeLaHoja,
  guardarElReemplazo,
  guardarLaEdicion,
  guardarUnPresupuestoNuevo,
  responderDesdeLaHoja,
} from "../../../servidor/presupuestos";
import type { ResultadoDeHoja } from "../../../ui/patrones/HojaDeAccionConMotivo.cliente";

// Las acciones de servidor de Presupuestos, expuestas a Next. Finas a propósito (ADR-015, punto 2). El pedido se lee y se valida en el servidor; la empresa, la persona y la sucursal no viajan. El
// id del presupuesto y la versión que se vio se ligan con `.bind` al armar la página (Next los cifra).

export async function crearPresupuestoAccion(pedido: unknown) {
  return guardarUnPresupuestoNuevo(pedido);
}

export async function editarPresupuestoAccion(pedido: unknown) {
  return guardarLaEdicion(pedido);
}

export async function reemplazarPresupuestoAccion(pedido: unknown) {
  return guardarElReemplazo(pedido);
}

export async function anularPresupuestoAccion(
  presupuestoId: string,
  versionEsperada: number,
  previo: ResultadoDeHoja,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  void previo;
  return anularDesdeLaHoja(presupuestoId, versionEsperada, datos);
}

export async function aceptarPresupuestoAccion(
  presupuestoId: string,
  versionEsperada: number,
  previo: ResultadoDeHoja,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  void previo;
  return responderDesdeLaHoja(presupuestoId, versionEsperada, "ACEPTADO", datos);
}

export async function rechazarPresupuestoAccion(
  presupuestoId: string,
  versionEsperada: number,
  previo: ResultadoDeHoja,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  void previo;
  return responderDesdeLaHoja(presupuestoId, versionEsperada, "RECHAZADO", datos);
}
