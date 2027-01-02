"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  bajarElGrupo,
  darDeAltaElGrupo,
  guardarElGrupo,
} from "../../../servidor/grupos-de-sucursales";

// Las acciones de «Grupos de sucursales». La validez, el permiso y el alcance los decide el servidor.

export async function crearGrupoAccion(
  claveDeCreacion: string,
  _previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return darDeAltaElGrupo(claveDeCreacion, datos);
}

export async function editarGrupoAccion(
  grupoId: string,
  versionEsperada: number,
  _previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return guardarElGrupo(grupoId, versionEsperada, datos);
}

export async function darDeBajaGrupoAccion(
  grupoId: string,
  versionEsperada: number,
): Promise<ResultadoDeAccion> {
  return bajarElGrupo(grupoId, versionEsperada);
}
