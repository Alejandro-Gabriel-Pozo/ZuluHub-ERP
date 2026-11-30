"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  anularLaDevolucionDelTicket,
  devolverLoCobradoDelTicket,
  type DevolucionAnuladaParaLaPantalla,
  type DevolucionHechaParaLaPantalla,
} from "../../../servidor/devolver";

// Las acciones de servidor de DEVOLVER lo cobrado de un ticket y ANULAR esa devolución, expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de
// este archivo, así que lo que hacen vive en `servidor/devolver.ts`. Escriben dinero: la clave de idempotencia la genera la pantalla por intento y la repite en cada reintento (repetir devuelve lo hecho, no
// lo duplica). La empresa, la persona, la sucursal y la caja no viajan en el pedido: las decide el servidor; el permiso lo exige cada caso de uso adentro.

export async function devolverLoCobradoAccion(
  pedido: unknown,
): Promise<Respuesta<DevolucionHechaParaLaPantalla>> {
  return devolverLoCobradoDelTicket(pedido);
}

export async function anularLaDevolucionAccion(
  pedido: unknown,
): Promise<Respuesta<DevolucionAnuladaParaLaPantalla>> {
  return anularLaDevolucionDelTicket(pedido);
}
