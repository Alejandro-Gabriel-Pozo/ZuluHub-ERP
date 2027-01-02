"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { darDeAltaElProfesional, guardarElProfesional } from "../../../servidor/turnos";

// Las acciones de servidor de Turnos, expuestas a Next. Finas a propósito (ADR-015, punto 2). La clave de creación, el id y la versión que se vio se ligan con `.bind` al armar la página.

export async function crearProfesionalAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElProfesional(claveDeCreacion, datos);
}

export async function editarProfesionalAccion(
  recursoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarElProfesional(recursoId, versionEsperada, datos);
}
