"use server";

import {
  asignarLosCodigos,
  type ResultadoDeLaAsignacionDeCodigos,
} from "../../../servidor/codigos-de-producto";

// La acción de servidor de «Códigos de producto» (17/12/2026), expuesta a Next. Fina a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que hace
// vive en `servidor/codigos-de-producto.ts`. La empresa y la persona no viajan: las decide el servidor.

/** Asigna el código de cada fila (producto y código) a los productos que todavía no tienen; devuelve el resultado de cada fila, en el mismo orden, o el error ya traducido. */
export async function asignarCodigosDeProductoAccion(
  filas: unknown,
): Promise<ResultadoDeLaAsignacionDeCodigos> {
  return asignarLosCodigos(filas);
}
