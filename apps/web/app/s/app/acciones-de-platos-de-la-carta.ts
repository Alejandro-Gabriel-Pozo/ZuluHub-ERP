"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  guardarLaFotoDelPlatoDeLaCarta,
  moverElRenglonDeLaCarta,
  mostrarElPlatoDeLaCarta,
  ocultarElPlatoDeLaCarta,
  type MovimientoLigado,
} from "../../../servidor/platos-de-la-carta";

// Las acciones de servidor de los platos de «Carta en línea» (DEC-CAT-048), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este
// archivo, así que lo que hacen vive en `servidor/platos-de-la-carta.ts`. Reciben el estado anterior que pasa `useActionState`. La sección, la versión de su orden, la lista como se vio, el producto
// y su versión se ligan con `.bind` al armar la página (Next los cifra, no viajan en un campo). La empresa y la persona no viajan: las decide el servidor.

/** ↑/↓: mueve un renglón un lugar dentro de su sección. */
export async function moverElRenglonAccion(
  ligado: MovimientoLigado,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return moverElRenglonDeLaCarta(ligado, datos);
}

/** «Guardar» de la hoja del plato: la foto y si se muestra en la carta. */
export async function guardarLaFotoDelPlatoAccion(
  ligado: Readonly<{ productoId: string; versionEsperada: number }>,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarLaFotoDelPlatoDeLaCarta(ligado, datos);
}

/** «Ocultar» o «Volver a mostrar» de la hoja del plato: el estado que se pide lo liga la página. */
export async function ocultarOMostrarElPlatoAccion(
  productoId: string,
  oculto: boolean,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return oculto ? ocultarElPlatoDeLaCarta(productoId) : mostrarElPlatoDeLaCarta(productoId);
}
