"use server";

import {
  bloquearLaHabitacionDeReservas,
  cambiarDeHabitacionDeReservas,
  levantarElBloqueoDeReservas,
} from "../../../servidor/bloqueos-de-reservas";
import type { ResultadoDeAccion } from "../../../servidor/acciones";

/** Las acciones de servidor de «Bloqueos» (Reservas), expuestas a Next; finas a propósito (ADR-015, punto 2). */

export async function crearBloqueoAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return bloquearLaHabitacionDeReservas(claveDeCreacion, datos);
}

export async function levantarBloqueoAccion(
  bloqueoId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return levantarElBloqueoDeReservas(bloqueoId);
}

export async function cambiarDeHabitacionAccion(
  estadiaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarDeHabitacionDeReservas(estadiaId, versionEsperada, datos);
}
