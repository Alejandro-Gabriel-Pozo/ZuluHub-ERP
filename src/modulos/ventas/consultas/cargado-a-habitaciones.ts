import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeAJson,
  importeDesdeTexto,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";

/**
 * Lo cargado a habitaciones y todavía sin cobrar (DEC-RES-113): no es plata en la caja ni algo «por cobrar» del bar. Es la ÚNICA suma: la usan el cierre del bar y «Tickets del día»; el detalle del servicio lee la misma habitación. Solo lee. Un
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

export type CargadoAHabitacion = Readonly<{ habitacion: string | null }>;

/** El número de habitación de cada ticket cargado y sin cobrar; una lectura por estadía distinta. */
export async function habitacionesDe(
  tx: TxDeConsultasDeVentas,
  contexto: ContextoOperativo,
  dependencias: Pick<DependenciasDeConsultasDeVentas, "habitacionDelTicket">,
  filas: readonly Readonly<{
    ticketId: string;
    estado: string;
    cargadoAEstadiaId: string | null;
  }>[],
): Promise<ReadonlyMap<string, CargadoAHabitacion>> {
  const porEstadia = new Map<string, string | null>();
  const cargados = new Map<string, CargadoAHabitacion>();
  for (const f of filas) {
    if (!estaCargadoAHabitacion(f) || f.cargadoAEstadiaId === null) continue;
    let habitacion = porEstadia.get(f.cargadoAEstadiaId);
    if (habitacion === undefined) {
      const datos = await dependencias.habitacionDelTicket?.datosEnTx(
        tx,
        contexto,
        f.cargadoAEstadiaId,
      );
      habitacion = datos?.habitacion ?? null;
      porEstadia.set(f.cargadoAEstadiaId, habitacion);
    }
    cargados.set(f.ticketId, { habitacion });
  }
  return cargados;
}

export const conHabitacion = (cargado: CargadoAHabitacion | undefined) =>
  cargado === undefined ? {} : { cargadoAHabitacion: cargado };
