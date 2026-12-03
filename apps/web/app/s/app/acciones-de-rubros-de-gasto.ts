"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  darDeAltaElRubroDeGasto,
  desactivarElRubroDeLaPantalla,
} from "../../../servidor/rubros-de-gasto";

// Las acciones de servidor de «Rubros de gasto» (Compras GS-1), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que
// hacen vive en `servidor/rubros-de-gasto.ts`. Reciben el estado anterior que pasa `useActionState`. El id del alta, o el rubro y la versión que se vio, los liga la página con `.bind` (Next los cifra, no
// viajan en un campo); la empresa y la persona las decide el servidor.

/** El alta: el id del intento lo liga la página con `.bind`. */
export async function crearRubroAccion(
  id: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElRubroDeGasto(id, datos);
}

/** Desactivar: el rubro y la versión que se vio los liga la página con `.bind`. */
export async function desactivarRubroAccion(
  rubroId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return desactivarElRubroDeLaPantalla(rubroId, versionEsperada);
}
