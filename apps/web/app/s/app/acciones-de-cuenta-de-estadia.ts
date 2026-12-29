"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { pasarLasNochesDeLaEstadia } from "../../../servidor/cuenta-de-estadia";

/** «Pasar las noches a la cuenta»: la estadía, la clave del envío y las noches las liga la página con `.bind`. */
export async function pasarNochesAccion(
  estadiaId: string,
  clave: string,
  renglonIds: readonly string[],
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return pasarLasNochesDeLaEstadia(estadiaId, clave, renglonIds);
}
