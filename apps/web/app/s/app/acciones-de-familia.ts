"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  agregarElProductoALaFamilia,
  cambiarElNombreDelProductoEnLaFamilia,
  guardarLosInterruptoresDeLaFamilia,
  quitarElProductoDeLaFamilia,
} from "../../../servidor/familia";

// Las acciones de servidor de la ficha de una familia, expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que
// hacen vive en `servidor/familia.ts`. Reciben el estado anterior que pasa `useActionState`. La familia y la versión que se vio los liga la página con `.bind` (Next los cifra, no viajan en un
// campo); la empresa y la persona las decide el servidor.

/** Los interruptores «Agrupar en la carta» y «Agrupar en el POS»: el formulario trae las dos casillas. */
export async function guardarInterruptoresDeFamiliaAccion(
  familiaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarLosInterruptoresDeLaFamilia(familiaId, versionEsperada, datos);
}

/** «Quitar» confirmado: el producto lo liga la página con `.bind` junto con la versión de la familia que se vio. */
export async function quitarProductoDeFamiliaAccion(
  familiaId: string,
  productoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return quitarElProductoDeLaFamilia(familiaId, productoId, versionEsperada);
}

/** El nombre del producto dentro de la familia: el producto y la versión de la familia que se vio los liga la página con `.bind`; el formulario trae el campo `nombreEnLaFamilia` (vacío = nombre completo). */
export async function cambiarNombreEnLaFamiliaAccion(
  familiaId: string,
  productoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElNombreDelProductoEnLaFamilia(familiaId, productoId, versionEsperada, datos);
}

/** «Agregar producto»: el formulario trae el producto tocado en `agregar`. */
export async function agregarProductoAFamiliaAccion(
  familiaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return agregarElProductoALaFamilia(familiaId, versionEsperada, datos);
}
