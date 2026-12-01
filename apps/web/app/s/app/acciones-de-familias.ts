"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { cambiarElEstadoDeUnaFamilia } from "../../../servidor/familias";

// La acción de servidor de «Desactivar» / «Reactivar» una familia, expuesta a Next. Fina a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que
// lo que hace vive en `servidor/familias.ts`. Recibe el estado anterior que pasa `useActionState`. La familia, la versión que se vio y el ESTADO que se quiere los liga la página con `.bind` (Next los
// cifra, no viajan en un campo); la empresa y la persona las decide el servidor. Repetirla da el mismo estado: no duplica ni deshace.

export async function cambiarElEstadoDeLaFamiliaAccion(
  familiaId: string,
  versionEsperada: number,
  activa: boolean,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return cambiarElEstadoDeUnaFamilia(familiaId, versionEsperada, activa);
}
