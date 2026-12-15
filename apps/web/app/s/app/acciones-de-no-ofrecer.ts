"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { noOfrecerHoyEnLaSeccion } from "../../../servidor/no-ofrecer";

// La acción de servidor de «No ofrecer hoy» / «Volver a ofrecer» (0174), expuesta a Next. Fina a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que
// hace vive en `servidor/no-ofrecer.ts`. La sección la liga la página con `.bind` (Next la cifra, no viaja en un campo); el producto y el estado que se quiere (`fuera`: no alterna) los manda el botón tocado. La
// empresa, la persona y el local los decide el servidor. Repetirla da el mismo estado: no duplica ni deshace.
export async function noOfrecerHoyAccion(
  seccionId: string,
  productoId: string,
  fuera: boolean,
): Promise<ResultadoDeAccion> {
  return noOfrecerHoyEnLaSeccion(seccionId, productoId, fuera);
}
