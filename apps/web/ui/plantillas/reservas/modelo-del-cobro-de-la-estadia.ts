import {
  importeATexto,
  importeDesdeTexto,
  restar,
} from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import type { EstadoDelCobro } from "../cobrar/modelo-de-cobro";

/** La parte pura de «Registrar cobro»: cuánto se cobra con lo escrito y qué se manda. Ningún importe pasa por un número de JavaScript. */

export type CajaDelCobro = Readonly<{ cajaId: string; etiqueta: string; fecha: string }>;

/** Cuánto se cobra: el saldo menos lo que falte (se puede cobrar una parte). `null` si no hay nada bien escrito o se pasa del saldo sin ser vuelto. */
export function seCobraDe(saldo: string, estado: EstadoDelCobro): string | null {
  const v = estado.vuelto;
  const sinDatosMalos = estado.filas.every((f) => Object.keys(f.erroresDeDatos).length === 0);
  if (v === null || !sinDatosMalos) return null;
  if (importeDesdeTexto(ARS, v.sobra).unidades !== 0n) return null;
  const seCobra = restar(importeDesdeTexto(ARS, saldo), importeDesdeTexto(ARS, v.falta));
  return seCobra.unidades > 0n ? importeATexto(seCobra) : null;
}

/** Lo que viaja al servidor: la estadía la agrega la página; ni sucursal, ni cliente, ni total. */
export const pedidoDelCobro = (
  cajaId: string,
  cobros: readonly Readonly<Record<string, unknown>>[],
): Readonly<Record<string, unknown>> => ({ cajaId, cobros });
