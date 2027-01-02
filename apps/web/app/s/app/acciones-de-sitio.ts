"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  guardarElSitioDeLaEmpresa,
  mostrarElAlojamientoDeLaEmpresa,
  publicarElSitioDeLaEmpresa,
} from "../../../servidor/sitio";

// Las acciones de servidor de «Sitio». Lo que la página vio (el sitio y su versión) se liga con `.bind`: Next lo cifra. La empresa y la persona no viajan.
export async function guardarElSitioAccion(
  ligado: Readonly<{ sitioId: string; versionEsperada: number | null }>,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarElSitioDeLaEmpresa(ligado, datos);
}

export async function publicarElSitioAccion(
  ligado: Readonly<{ publicado: boolean; versionEsperada: number }>,
): Promise<ResultadoDeAccion> {
  return publicarElSitioDeLaEmpresa(ligado);
}

export async function mostrarElAlojamientoAccion(
  ligado: Readonly<{ mostrar: boolean; versionEsperada: number }>,
): Promise<ResultadoDeAccion> {
  return mostrarElAlojamientoDeLaEmpresa(ligado);
}
