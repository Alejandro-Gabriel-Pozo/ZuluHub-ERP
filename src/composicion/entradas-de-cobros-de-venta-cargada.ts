import { z } from "zod";
import { MAXIMO_DE_COBROS_POR_COMPROBANTE } from "../modulos/venta_sin_emision/publico";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera del selector de cobros (CVC-3): de lo que manda el navegador a lo que reciben la consulta y los casos de uso. Lista de permitidos (`strictObject`). La forma del cobro «COBROS» la usan además la
 * carga y la corrección (`entradas-de-venta-sin-emision.ts`): una sola.
 */

/** La fecha de un filtro, por su forma; que exista en el calendario lo decide la consulta. */
export const fechaDeFiltro = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const losCobros = z
  .array(z.strictObject({ cobroId: identificador, importeCubierto: decimal }))
  .min(1)
  .max(MAXIMO_DE_COBROS_POR_COMPROBANTE);
export const cobroConCobros = z.strictObject({ tipo: z.literal("COBROS"), cobros: losCobros });

/** CVC-3, el selector de cobros. La sucursal la liga la página y la consulta la verifica contra el alcance; `buscar` es lo que la persona escribe (número de ticket o importe). */
export type EntradaWebDeCobrosParaVincular = Readonly<{
  sucursalId: string;
  tipo?: "TICKET" | "INGRESO_DE_DINERO" | undefined;
  desde?: string | undefined;
  hasta?: string | undefined;
  buscar?: string | undefined;
  cobroIds?: readonly string[] | undefined;
  despuesDe?: Readonly<{ registradoEn: string; id: string }> | undefined;
}>;
export type EntradaWebDeVincularCobros = Readonly<{
  comprobanteId: string;
  cobros: readonly Readonly<{ cobroId: string; importeCubierto: string }>[];
}>;
export type EntradaWebDeDesvincularCobro = Readonly<{
  comprobanteId: string;
  cobroId: string;
  motivo: string;
}>;

const formaDeCobrosParaVincular = z.strictObject({
  sucursalId: identificador,
  tipo: z.enum(["TICKET", "INGRESO_DE_DINERO"]).optional(),
  desde: fechaDeFiltro.optional(),
  hasta: fechaDeFiltro.optional(),
  buscar: texto.optional(),
  cobroIds: z.array(identificador).min(1).max(MAXIMO_DE_COBROS_POR_COMPROBANTE).optional(),
  despuesDe: z.strictObject({ registradoEn: z.iso.datetime(), id: identificador }).optional(),
});
const formaDeVincularCobros = z.strictObject({ comprobanteId: identificador, cobros: losCobros });
const formaDeDesvincularCobro = z.strictObject({
  comprobanteId: identificador,
  cobroId: identificador,
  motivo: texto,
});

export function entradaDeCobrosParaVincular(
  crudo: unknown,
): Resultado<EntradaWebDeCobrosParaVincular, ErrorDeEntrada> {
  return leer(formaDeCobrosParaVincular, crudo);
}
export function entradaDeVincularCobros(
  crudo: unknown,
): Resultado<EntradaWebDeVincularCobros, ErrorDeEntrada> {
  return leer(formaDeVincularCobros, crudo);
}
export function entradaDeDesvincularCobro(
  crudo: unknown,
): Resultado<EntradaWebDeDesvincularCobro, ErrorDeEntrada> {
  return leer(formaDeDesvincularCobro, crudo);
}
