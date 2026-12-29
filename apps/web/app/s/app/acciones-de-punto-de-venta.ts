"use server";

import {
  cargarLosPuntosDeVenta,
  darDeAltaUnPuntoDeVenta,
} from "../../../servidor/punto-de-venta-del-comprobante";

// Las acciones del selector de punto de venta. Finas: la empresa y la persona las decide el servidor; el proveedor y el número los valida de nuevo la composición.

export async function puntosDeVentaDelProveedorAccion(parteId: string) {
  return cargarLosPuntosDeVenta(parteId);
}

export async function darDeAltaPuntoDeVentaAccion(parteId: string, numero: number) {
  return darDeAltaUnPuntoDeVenta(parteId, numero);
}
