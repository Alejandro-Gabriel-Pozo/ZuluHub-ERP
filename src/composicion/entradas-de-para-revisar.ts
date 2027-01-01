import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import { leer, texto, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/** La frontera de «Para revisar»: la sucursal y desde qué fila seguir. Si valen lo decide la consulta. */
const esquema = z.strictObject({ sucursalId: texto, antesDe: texto.optional() });

export function entradaDeParaRevisar(
  crudo: unknown,
): Resultado<z.infer<typeof esquema>, ErrorDeEntrada> {
  return leer(esquema, crudo);
}

/** Marcar o desmarcar: la página liga estos valores; el servidor igual comprueba su forma. */
const esquemaDeMarcar = z.strictObject({
  sucursalId: texto,
  id: texto,
  revisada: z.boolean(),
  numeroVisto: z.number().int().min(0).max(1000),
  claveIdempotencia: texto,
});

export function entradaDeMarcarRevisada(
  crudo: unknown,
): Resultado<z.infer<typeof esquemaDeMarcar>, ErrorDeEntrada> {
  return leer(esquemaDeMarcar, crudo);
}
