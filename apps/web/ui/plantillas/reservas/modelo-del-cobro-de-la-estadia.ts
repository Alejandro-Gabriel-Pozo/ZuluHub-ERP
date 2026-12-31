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

/** Una ficha parecida para elegir, con lo que coincide ya dicho. */
export type FichaParaElegir = Readonly<{
  parteId: string;
  nombre: string;
  coincide: string;
  /** Otra se lee igual y no hay dato que las separe: no se elige desde acá, se usa «Vincular cliente». */
  indistinguible?: boolean;
}>;

export const FICHA_NUEVA = "NUEVA";

/** Lo elegido vale solo mientras siga ofrecido; sin fichas parecidas no se elige nada (`undefined`), y sin elegir todavía, vacío. */
export function fichaElegida(
  parecidas: readonly FichaParaElegir[],
  eleccion: string,
): string | undefined {
  if (parecidas.length === 0) return undefined;
  const ofrecida = parecidas.some((f) => f.parteId === eleccion && f.indistinguible !== true);
  return eleccion === FICHA_NUEVA || ofrecida ? eleccion : "";
}

/** Lo que viaja al servidor: la estadía la agrega la página; ni sucursal, ni total; del cliente, solo la ficha elegida entre las parecidas. */
export const pedidoDelCobro = (
  cajaId: string,
  cobros: readonly Readonly<Record<string, unknown>>[],
  ficha: string | undefined,
): Readonly<Record<string, unknown>> => ({
  cajaId,
  cobros,
  ...(ficha === undefined ? {} : { ficha }),
});
