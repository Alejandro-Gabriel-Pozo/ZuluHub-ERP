import {
  importeAJson,
  importeDesdeTexto,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";

/**
 * Lo cargado a habitaciones y todavía sin cobrar (DEC-RES-113): no es plata en la caja ni algo «por cobrar» del bar. Es la ÚNICA suma: la usan el cierre del bar y «Tickets del día». Solo lee. Un
 * ticket anulado deja de contar; el día en que exista el cobro de la estadía, el ticket cobrado deja de estar EMITIDO y tampoco cuenta.
 */
export function estaCargadoAHabitacion(
  t: Readonly<{ estado: string; cargadoAEstadiaId: string | null }>,
): boolean {
  return t.estado === "EMITIDO" && t.cargadoAEstadiaId !== null;
}

/** `null` si no hay nada cargado. */
export function sumaCargadaAHabitaciones(
  tickets: readonly Readonly<{
    estado: string;
    cargadoAEstadiaId: string | null;
    totalVigente: string;
  }>[],
): ImporteJson | null {
  let total = importeDesdeTexto(ARS, "0");
  for (const t of tickets) {
    if (estaCargadoAHabitacion(t)) total = sumar(total, importeDesdeTexto(ARS, t.totalVigente));
  }
  return total.unidades === 0n ? null : importeAJson(total);
}
