"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { devolverLaSenaDeLaEstadia } from "../../../servidor/cuenta-de-estadia";

/** «Devolver» una seña: la estadía la liga la página con `.bind`; el resto del pedido lo arma la hoja y lo valida el servidor. */
export async function devolverSenaAccion(
  estadiaId: string,
  pedido: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return devolverLaSenaDeLaEstadia(estadiaId, pedido);
}
