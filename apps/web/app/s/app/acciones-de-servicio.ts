"use server";

import {
  abrirElServicioDeLaSucursal,
  cerrarElServicioDeLaSucursal,
} from "../../../servidor/servicios";

// Las acciones de servidor de la franja «abrir/cerrar el servicio» (SAL-SRV), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este
// archivo, así que lo que hacen vive en `servidor/servicios.ts`. Reciben el pedido tal como lo arma la pantalla (sin tipo: se lee y se valida en el servidor) y devuelven la respuesta ya traducida
// (ADR-016). La empresa, la persona y la sucursal no viajan: las decide el servidor. Abrir lleva la clave que generó la pantalla (repetirla no abre otro); cerrar se resuelve por el estado del servicio.

export async function abrirServicioAccion(entrada: unknown) {
  return abrirElServicioDeLaSucursal(entrada);
}

export async function cerrarServicioAccion(entrada: unknown) {
  return cerrarElServicioDeLaSucursal(entrada);
}
