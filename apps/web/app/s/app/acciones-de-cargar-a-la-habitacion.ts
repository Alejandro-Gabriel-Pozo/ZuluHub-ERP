"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { VentaACuentaParaLaPantalla } from "../../../../../src/composicion/vender-a-cuenta-web";
import {
  cerrarLaMesaALaHabitacionDelSalon,
  venderALaHabitacionDelMostrador,
} from "../../../servidor/cargar-a-la-habitacion";

// Las acciones de servidor de «Cargar a la habitación», expuestas a Next. Finas (ADR-015): la cuenta y el ejemplar los genera la pantalla por intento y los repite en cada reintento (repetir devuelve lo
// hecho). La empresa, la persona y la sucursal las decide el servidor; el permiso lo exige cada caso de uso.

export async function venderLaVentaALaHabitacionAccion(
  pedido: unknown,
): Promise<Respuesta<VentaACuentaParaLaPantalla>> {
  return venderALaHabitacionDelMostrador(pedido);
}

export async function cerrarLaMesaALaHabitacionAccion(
  pedido: unknown,
): Promise<Respuesta<VentaACuentaParaLaPantalla>> {
  return cerrarLaMesaALaHabitacionDelSalon(pedido);
}
