"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  ajustarElPrecioDeLaNoche,
  copiarElPrecioDeLaNoche,
  darLaCortesiaDeLaNoche,
  ponerElPrecioDeLaEstadia,
  quitarElPrecioDeLaNoche,
  type ConceptoVisto,
} from "../../../servidor/reserva-de-reservas";

/** El precio de una noche en «Reserva»: la estadía, la clave del envío y lo que se vio los liga la página con `.bind`; repetir el envío es inocuo (misma clave). */
export async function ajustarPrecioDeLaNocheAccion(
  estadiaId: string,
  clave: string,
  vistos: readonly ConceptoVisto[],
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return ajustarElPrecioDeLaNoche(estadiaId, clave, vistos, datos);
}

export async function quitarPrecioDeLaNocheAccion(
  estadiaId: string,
  clave: string,
  renglonIds: readonly string[],
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return quitarElPrecioDeLaNoche(estadiaId, clave, renglonIds, datos);
}

export async function copiarPrecioDeLaNocheAccion(
  estadiaId: string,
  clave: string,
  noche: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return copiarElPrecioDeLaNoche(estadiaId, clave, noche);
}

export async function darCortesiaDeLaNocheAccion(
  estadiaId: string,
  clave: string,
  noche: string,
  renglonIds: readonly string[],
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darLaCortesiaDeLaNoche(estadiaId, clave, noche, renglonIds, datos);
}

export async function ponerPrecioAccion(
  estadiaId: string,
  clave: string,
  tarifas: readonly Readonly<{ tarifaId: string; total: string }>[],
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return ponerElPrecioDeLaEstadia(estadiaId, clave, tarifas, datos);
}
