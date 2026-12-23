import { esUuidCanonico } from "../identificadores/marca";

/**
 * Lo que la persona eligió, al cargar una factura «a cuenta», sobre los tickets del cliente que todavía no están facturados (0238): incluir algunos en la factura, o que es deuda nueva. Un solo lugar
 * para su forma: la comparten los comprobantes cargados, la cuenta corriente y la entrada de la web.
 */
export type EleccionDeTickets =
  | Readonly<{ eleccion: "INCLUYE"; ticketIds: readonly string[] }>
  | Readonly<{ eleccion: "DEUDA_NUEVA" }>;

export const MAXIMO_DE_TICKETS_POR_FACTURA = 200;

/** `null` si no eligió; `undefined` si lo que vino no tiene una forma admitida. Los ids salen sin repetir y ordenados (la misma elección da la misma huella). */
export function eleccionDeTicketsDesde(crudo: unknown): EleccionDeTickets | null | undefined {
  if (crudo === null || crudo === undefined) return null;
  if (typeof crudo !== "object") return undefined;
  const { eleccion, ticketIds } = crudo as Readonly<Record<string, unknown>>;
  if (eleccion === "DEUDA_NUEVA") return ticketIds === undefined ? { eleccion } : undefined;
  if (eleccion !== "INCLUYE" || !Array.isArray(ticketIds)) return undefined;
  if (ticketIds.length < 1 || ticketIds.length > MAXIMO_DE_TICKETS_POR_FACTURA) return undefined;
  const ids = new Set<string>();
  for (const id of ticketIds) {
    if (typeof id !== "string" || !esUuidCanonico(id) || ids.has(id)) return undefined;
    ids.add(id);
  }
  return { eleccion, ticketIds: [...ids].sort() };
}
