"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  cargarLaCuentaDesdeLaFicha,
  confirmarLaCuentaDesdeLaFicha,
  marcarLaCuentaDesdeLaFicha,
} from "../../../servidor/cuenta-bancaria";

// Las acciones de la cuenta bancaria del proveedor. Finas a propósito (ADR-015): la directiva tiene que ser lo primero del archivo. El proveedor, la versión vista y la cuenta llegan ligados con `.bind`.

export async function cargarCuentaBancariaAccion(
  proveedorId: string,
  versionVista: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cargarLaCuentaDesdeLaFicha(proveedorId, versionVista, datos);
}

export async function confirmarCuentaBancariaAccion(
  proveedorId: string,
  cuentaId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return confirmarLaCuentaDesdeLaFicha(proveedorId, cuentaId, datos);
}

export async function marcarCuentaConProblemaAccion(
  proveedorId: string,
  cuentaId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return marcarLaCuentaDesdeLaFicha(proveedorId, cuentaId, datos);
}
