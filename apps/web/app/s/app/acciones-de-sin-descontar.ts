"use server";

import {
  ajustarLaVentaPendiente,
  descontarLaVentaPendiente,
} from "../../../servidor/ventas-sin-descontar";

// Las acciones de «Ventas sin descontar» (DEC-STK-030). Finas a propósito (ADR-015, punto 2): del pedido solo valen el pendiente y si se confirmó el negativo; la empresa, la sucursal y quién actúa los decide el
// servidor, que además valida la forma.

export async function descontarPendienteAccion(pendienteId: string, confirmar: boolean) {
  return descontarLaVentaPendiente(pendienteId, confirmar);
}

export async function ajustarPendienteAccion(pendienteId: string) {
  return ajustarLaVentaPendiente(pendienteId);
}
