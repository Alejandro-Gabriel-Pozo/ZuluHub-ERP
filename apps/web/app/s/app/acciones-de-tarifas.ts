"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  bajarElFeriado,
  bajarLaTemporada,
  cambiarElEstadoDeTarifa,
  darDeAltaElConcepto,
  darDeAltaElFeriado,
  darDeAltaLaRegla,
  darDeAltaLaTarifa,
  darDeAltaLaTemporada,
  darDeAltaLosVinculos,
  guardarLaTarifa,
  guardarLosPrecios,
  sacarElConcepto,
  sacarElVinculo,
  sacarLaRegla,
  type LigadoDeRegla,
} from "../../../servidor/tarifas-de-reservas";

// Las acciones de servidor de «Tarifas», expuestas a Next. Finas (ADR-015, punto 2): lo que hacen vive en `servidor/tarifas-de-reservas.ts`. Las claves de creación, la tarifa y la versión que
// se vio se ligan con `.bind` al armar la página.

export async function crearTarifaAccion(
  claveDeCreacion: string,
  claveDelConcepto: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaLaTarifa(claveDeCreacion, claveDelConcepto, datos);
}

export async function editarTarifaAccion(
  tarifaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarLaTarifa(tarifaId, versionEsperada, datos);
}

export async function pausarTarifaAccion(
  tarifaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElEstadoDeTarifa(tarifaId, versionEsperada, false);
}

export async function reactivarTarifaAccion(
  tarifaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElEstadoDeTarifa(tarifaId, versionEsperada, true);
}

export async function agregarConceptoAccion(
  claveDeCreacion: string,
  tarifaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElConcepto(claveDeCreacion, tarifaId, versionEsperada, datos);
}

export async function quitarConceptoAccion(
  tarifaId: string,
  versionEsperada: number,
  conceptoId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return sacarElConcepto(tarifaId, versionEsperada, conceptoId);
}

export async function agregarTemporadaAccion(
  claveDeCreacion: string,
  tarifaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaLaTemporada(claveDeCreacion, tarifaId, versionEsperada, datos);
}

export async function darDeBajaTemporadaAccion(
  tarifaId: string,
  versionEsperada: number,
  temporadaId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return bajarLaTemporada(tarifaId, versionEsperada, temporadaId);
}

export async function guardarPreciosAccion(
  claveDeCreacion: string,
  tarifaId: string,
  versionEsperada: number,
  temporadaId: string,
  cambios: readonly unknown[],
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarLosPrecios(claveDeCreacion, tarifaId, versionEsperada, temporadaId, cambios);
}

export async function agregarFeriadoAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElFeriado(claveDeCreacion, datos);
}

export async function darDeBajaFeriadoAccion(
  feriadoId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return bajarElFeriado(feriadoId);
}

export async function agregarReglaAccion(
  ligado: LigadoDeRegla,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaLaRegla(ligado, datos);
}

export async function quitarReglaAccion(
  ligado: LigadoDeRegla,
  combinacion: unknown,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return sacarLaRegla(ligado, combinacion);
}

export async function vincularAccion(
  claveDeCreacion: string,
  tarifaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaLosVinculos(claveDeCreacion, tarifaId, versionEsperada, datos);
}

export async function desvincularAccion(
  tarifaId: string,
  miembroId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return sacarElVinculo(tarifaId, miembroId, versionEsperada);
}
