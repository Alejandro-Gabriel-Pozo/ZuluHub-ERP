"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  cambiarElEstadoDeUnaPromocion,
  darDeAltaLaPromocion,
  guardarUnaVersionDeLaPromocion,
  type ResultadoDeLaPromocion,
} from "../../../servidor/promociones";
import { cambiarElSaleEnLaCartaDeUnaPromocion } from "../../../servidor/sale-en-la-carta";

// La acción de servidor de «Nueva promoción» (E8-T10), expuesta a Next. Fina a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que
// hace vive en `servidor/promociones.ts`. La empresa y la persona no viajan: las decide el servidor; del navegador solo se lee el pedido, que el servidor valida entero antes de escribir.

/** Da de alta la promoción: repetir con los mismos identificadores devuelve la ya creada, sin duplicar. */
export async function crearLaPromocionAccion(pedido: unknown): Promise<ResultadoDeLaPromocion> {
  return darDeAltaLaPromocion(pedido);
}

/**
 * «Desactivar» / «Reactivar» una promoción. Recibe el estado anterior que pasa `useActionState`. La promoción y el ESTADO que se quiere los liga la página con `.bind` (Next los cifra, no viajan en un
 * campo); la empresa y la persona las decide el servidor. Repetirla da el mismo estado: no duplica ni deshace.
 */
export async function cambiarElEstadoDeLaPromocionAccion(
  promocionId: string,
  activa: boolean,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return cambiarElEstadoDeUnaPromocion(promocionId, activa);
}

/** «Guardar versión» al editar: una versión nueva del contenido. Repetir el mismo envío (mismo `versionId`) no crea otra; con otra versión esperada, rechaza. */
export async function guardarLaPromocionAccion(pedido: unknown): Promise<ResultadoDeLaPromocion> {
  return guardarUnaVersionDeLaPromocion(pedido);
}

/** «Sale en la carta»: pone la promoción en la carta del local elegido, o la saca. Fija un estado (no alterna): repetirlo da el mismo estado, sin duplicar ni deshacer. */
export async function cambiarElSaleEnLaCartaAccion(pedido: unknown): Promise<ResultadoDeAccion> {
  return cambiarElSaleEnLaCartaDeUnaPromocion(pedido);
}
