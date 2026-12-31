"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { deshacerElCambioDeReservas } from "../../../servidor/deshacer-de-reservas";

/** La acción de servidor de «Deshacer», expuesta a Next; fina a propósito (ADR-015, punto 2). La estadía, la versión, la clave y cómo se ve la habitación las liga la página. */
export async function deshacerCambioAccion(
  estadiaId: string,
  versionEsperada: number,
  clave: string,
  estado: Parameters<typeof deshacerElCambioDeReservas>[3],
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return deshacerElCambioDeReservas(estadiaId, versionEsperada, clave, estado, datos);
}
