"use server";

import {
  darDeAltaRapidaDeLasFilas,
  darDeAltaRapidaDeUnProducto,
  type ResultadoDeLaAltaRapida,
  type ResultadoDeLaCargaRapida,
} from "../../../servidor/alta-rapida-de-producto";

// La acción de servidor del alta rápida de un producto de la cocina (DEC-PRO-011), expuesta a Next. Fina a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de
// este archivo, así que lo que hace vive en `servidor/alta-rapida-de-producto.ts`. La empresa y la persona no viajan: las decide el servidor.

/** Da de alta un producto con nombre, clase y unidad y, si lleva stock, lo deja controlado. Devuelve lo que quedó o el error ya traducido; no redirige. */
export async function altaRapidaDeProductoAccion(
  datos: FormData,
): Promise<ResultadoDeLaAltaRapida> {
  return darDeAltaRapidaDeUnProducto(datos);
}

/** La carga rápida: da de alta cada fila (nombre, clase y unidad, cada una con su clave de creación) y devuelve el resultado de cada una; si todas quedaron bien, lleva a la lista de productos. */
export async function cargaRapidaDeProductosAccion(
  filas: unknown,
): Promise<ResultadoDeLaCargaRapida> {
  return darDeAltaRapidaDeLasFilas(filas);
}
