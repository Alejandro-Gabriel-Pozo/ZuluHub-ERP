import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import { leer, texto, type ErrorDeEntrada } from "./entradas-de-facturacion";

/** La frontera de «Para revisar»: la sucursal y desde qué fila seguir. Si valen lo decide la consulta. */
const esquema = z.strictObject({ sucursalId: texto, antesDe: texto.optional() });

export function entradaDeParaRevisar(
  crudo: unknown,
): Resultado<z.infer<typeof esquema>, ErrorDeEntrada> {
  return leer(esquema, crudo);
}
