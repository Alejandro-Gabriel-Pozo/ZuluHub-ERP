"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  crearElConceptoDeLaPantalla,
  darDeAltaElPuntoDeLaPantalla,
  desactivarElConceptoDeLaPantalla,
} from "../../../servidor/ventas-cargadas";

// Las acciones de servidor de las pantallas de «Comprobantes de venta cargados» (CVC-3a-2), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo,
// así que lo que hacen vive en `servidor/ventas-cargadas.ts`. Reciben el estado anterior que pasa `useActionState`. El id del alta (y el emisor), o el concepto y la versión que se vio, los liga la página con `.bind`
// (Next los cifra, no viajan en un campo); la empresa y la persona las decide el servidor.

/** El alta de un punto de venta externo: el id del intento y el emisor los liga la página con `.bind`. */
export async function darDeAltaElPuntoAccion(
  clave: string,
  emisorId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElPuntoDeLaPantalla(clave, emisorId, datos);
}

/** El alta de un concepto: el id del intento lo liga la página con `.bind`. */
export async function crearConceptoAccion(
  clave: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return crearElConceptoDeLaPantalla(clave, datos);
}

/** Desactivar un concepto: el concepto y la versión que se vio los liga la página con `.bind`. */
export async function desactivarConceptoAccion(
  conceptoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return desactivarElConceptoDeLaPantalla(conceptoId, versionEsperada);
}
