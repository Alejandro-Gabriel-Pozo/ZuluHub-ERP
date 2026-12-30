"use server";

import { confirmarLosDatosFiscalesDelFormulario } from "../../../servidor/datos-fiscales";

/** «Confirmar datos fiscales»: el pedido lleva su clave de idempotencia y el comprobante; lo demás lo decide el servidor. */
export async function confirmarDatosFiscalesAccion(
  pedido: unknown,
): ReturnType<typeof confirmarLosDatosFiscalesDelFormulario> {
  return confirmarLosDatosFiscalesDelFormulario(pedido);
}
