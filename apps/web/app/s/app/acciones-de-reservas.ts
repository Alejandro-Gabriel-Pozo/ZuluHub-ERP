"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  bloquearLaHabitacionDeReservas,
  cambiarElEstadoDelTipo,
  cambiarElTipoDeLaHabitacion,
  cambiarLaCapacidadDelTipo,
  darDeAltaElTipo,
  darDeAltaLaHabitacion,
  darDeBajaLaHabitacionDeReservas,
  guardarElTipo,
  guardarLaHabitacion,
  levantarElBloqueoDeReservas,
  reactivarLaHabitacionDeReservas,
} from "../../../servidor/reservas";

// Las acciones de servidor de «Tipos de habitación», «Habitaciones» y «Bloqueos» (Reservas), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero
// de este archivo, así que lo que hacen vive en `servidor/reservas.ts`. Reciben el estado anterior que pasa `useActionState`. La clave de creación, el tipo o la habitación y la versión que se vio se
// ligan con `.bind` al armar la página: Next los cifra, no viajan en un campo. La empresa, la persona y la sucursal no viajan: las decide el servidor.

export async function crearTipoAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElTipo(claveDeCreacion, datos);
}

export async function editarTipoAccion(
  tipoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarElTipo(tipoId, versionEsperada, datos);
}

export async function cambiarCapacidadAccion(
  claveDeCreacion: string,
  tipoId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarLaCapacidadDelTipo(claveDeCreacion, tipoId, datos);
}

export async function desactivarTipoAccion(
  tipoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElEstadoDelTipo(tipoId, versionEsperada, false);
}

export async function reactivarTipoAccion(
  tipoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElEstadoDelTipo(tipoId, versionEsperada, true);
}

export async function crearHabitacionAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaLaHabitacion(claveDeCreacion, datos);
}

export async function editarHabitacionAccion(
  habitacionId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarLaHabitacion(habitacionId, versionEsperada, datos);
}

export async function cambiarTipoDeHabitacionAccion(
  claveDeCreacion: string,
  habitacionId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElTipoDeLaHabitacion(claveDeCreacion, habitacionId, datos);
}

export async function darDeBajaHabitacionAccion(
  habitacionId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeBajaLaHabitacionDeReservas(habitacionId, versionEsperada, datos);
}

export async function reactivarHabitacionAccion(
  habitacionId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return reactivarLaHabitacionDeReservas(habitacionId, versionEsperada);
}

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
