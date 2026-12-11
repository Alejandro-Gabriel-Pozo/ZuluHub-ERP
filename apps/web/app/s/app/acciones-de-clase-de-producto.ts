"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { cambiarLaClase } from "../../../servidor/clase-de-producto";

// La acción de servidor de «Cambiar clase» de un producto, expuesta a Next. Fina a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que
// hace vive en `servidor/clase-de-producto.ts`. Recibe el estado anterior que pasa `useActionState`. El producto, la clase que se quiere y la versión que se vio los liga la página con `.bind` (Next los
// cifra, no viajan en un campo); la empresa y la persona las decide el servidor. Repetirla da la misma clase: no duplica ni deshace.

export async function cambiarLaClaseDelProductoAccion(
  productoId: string,
  claseNueva: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return cambiarLaClase(productoId, claseNueva, versionEsperada);
}
