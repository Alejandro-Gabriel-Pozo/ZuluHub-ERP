"use server";

import {
  preguntarPorLaSena,
  registrarElCobroDeLaSena,
} from "../../../servidor/cobro-de-la-estadia";

/** «Registrar cobro»: la estadía la liga la página con `.bind`; del navegador viene lo que se cobra y la clave del intento. */
export async function registrarCobroDeLaEstadiaAccion(estadiaId: string, pedido: unknown) {
  return registrarElCobroDeLaSena(estadiaId, pedido);
}

export async function preguntarPorElCobroDeLaEstadiaAccion(estadiaId: string, pedido: unknown) {
  return preguntarPorLaSena(estadiaId, pedido);
}
