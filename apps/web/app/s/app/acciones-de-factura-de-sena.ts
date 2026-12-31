"use server";

import { emitirLaFacturaDeLaSena } from "../../../servidor/factura-de-sena";

export async function emitirFacturaDeSenaAccion(pedido: unknown) {
  return emitirLaFacturaDeLaSena(pedido);
}
