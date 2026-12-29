"use server";

import {
  emitirLaFacturaDeLaEstadia,
  verLaFacturaDeLaEstadia,
} from "../../../servidor/factura-de-estadia";

export async function verFacturaDeEstadiaAccion(pedido: unknown) {
  return verLaFacturaDeLaEstadia(pedido);
}

export async function emitirFacturaDeEstadiaAccion(pedido: unknown) {
  return emitirLaFacturaDeLaEstadia(pedido);
}
