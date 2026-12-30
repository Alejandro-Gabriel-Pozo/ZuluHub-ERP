"use server";

import { guardarLaPolitica, verLaPolitica } from "../../../servidor/politica-de-cancelacion";

export async function guardarPoliticaAccion(pedido: unknown) {
  return guardarLaPolitica(pedido);
}

export async function verPoliticaAccion() {
  return verLaPolitica();
}
