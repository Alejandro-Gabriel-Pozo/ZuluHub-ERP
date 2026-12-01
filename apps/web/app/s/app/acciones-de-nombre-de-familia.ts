"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  darDeAltaLaFamilia,
  guardarElNombreDeLaFamilia,
} from "../../../servidor/nombre-de-familia";

// Las acciones de servidor de «Nueva familia» y «Renombrar», expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo
// que hacen vive en `servidor/nombre-de-familia.ts`. Reciben el estado anterior que pasa `useActionState`. La clave de creación, o la familia y la versión que se vio, las liga la página con `.bind`
// (Next las cifra, no viajan en un campo); la empresa y la persona las decide el servidor.

/** El alta: la clave de creación la liga la página con `.bind`. */
export async function crearFamiliaAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaLaFamilia(claveDeCreacion, datos);
}

/** Renombrar: la familia y la versión que se vio las liga la página con `.bind`. */
export async function renombrarFamiliaAccion(
  familiaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarElNombreDeLaFamilia(familiaId, versionEsperada, datos);
}
