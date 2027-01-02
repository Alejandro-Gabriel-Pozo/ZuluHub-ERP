"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  altaDeAgencia,
  anularLiquidacionDeAgencia,
  cambioDeAgencia,
  liquidarAgencia,
  ponerEnLaReserva,
  quitarDeLaReserva,
} from "../../../servidor/agencias";

// Las acciones de servidor de «Agencias y comisiones», expuestas a Next. Finas: lo que hacen vive en `servidor/agencias.ts`. Lo que la página liga con `.bind` (ids, versión vista) Next lo cifra: no viaja en
// un campo. La empresa y la persona las decide el servidor.

export async function cargarAgenciaAccion(
  id: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return altaDeAgencia(id, datos);
}

export async function guardarComisionAccion(
  id: string,
  version: number,
  activa: boolean,
  porcentaje: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambioDeAgencia(id, version, activa, porcentaje, datos);
}

export async function cambiarEstadoDeAgenciaAccion(
  id: string,
  version: number,
  activa: boolean,
  porcentaje: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return cambioDeAgencia(id, version, activa, porcentaje, null);
}

export async function ponerAgenciaAccion(
  habitaciones: readonly string[],
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return ponerEnLaReserva(habitaciones, datos);
}

export async function quitarAgenciaAccion(
  estadiaId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return quitarDeLaReserva(estadiaId);
}

export async function liquidarAgenciaAccion(
  id: string,
  agenciaId: string,
  sucursalId: string,
  volverA: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return liquidarAgencia(id, agenciaId, sucursalId, volverA, datos);
}

export async function anularLiquidacionAccion(
  id: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return anularLiquidacionDeAgencia(id, datos);
}
