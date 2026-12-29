import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, type ImporteJson } from "../../../primitivas/dinero/importe";
import { estaSaldado, type SaldadoDeVentas } from "../casos-de-uso/saldado-del-ticket";

/** Con qué se saldó una venta a cuenta que ya no debe nada (el dueño, 26/12/2026): la pantalla elige el rótulo. Los importes en cero también viajan. */
export type SaldadoParaMostrar = Readonly<{
  cobrado: ImporteJson;
  notaDeCredito: ImporteJson;
  compensado: ImporteJson;
}>;

const CERO = "0.00";

/** Los EMITIDO saldados de estos tickets, en UNA lectura. Uno con algo por saldar, o saldado por una forma que no se nombra, no figura (sigue «Por cobrar»). */
export async function saldadosParaMostrar(
  tx: Readonly<{ saldadoDeVentas: SaldadoDeVentas }>,
  contexto: ContextoOperativo,
  tickets: readonly Readonly<{ ticketId: string; estado: string }>[],
): Promise<ReadonlyMap<string, SaldadoParaMostrar>> {
  const emitidos = tickets.filter((t) => t.estado === "EMITIDO").map((t) => t.ticketId);
  if (emitidos.length === 0) return new Map();
  const saldados = await tx.saldadoDeVentas.deLosTickets(contexto.empresaId, emitidos);
  const resultado = new Map<string, SaldadoParaMostrar>();
  for (const [ticketId, s] of saldados) {
    if (!estaSaldado(s)) continue;
    const formas = {
      cobrado: importeAJson(s.cobrado),
      notaDeCredito: importeAJson(s.notaDeCredito),
      compensado: importeAJson(s.compensado),
    };
    if (Object.values(formas).some((f) => f.monto !== CERO)) resultado.set(ticketId, formas);
  }
  return resultado;
}

/** La clave `saldado` solo existe en el ticket que lo está. */
export const conSaldado = (saldado: SaldadoParaMostrar | undefined) =>
  saldado === undefined ? {} : { saldado };

/**
 * Lo que el cliente ya pagó de una venta a cuenta y le quedará a favor si se la anula (dueño, 26/12/2026), para avisarlo ANTES de anular; `null` si no hay nada. Cobrada en la caja, es lo que las notas
 * de crédito ya dejaron a favor (esa plata no se devuelve otra vez); sin cobrar en caja, lo pagado desde la cuenta con plata o saldo.
 */
export async function quedaAFavorAlAnular(
  tx: Readonly<{ saldadoDeVentas: SaldadoDeVentas }>,
  contexto: ContextoOperativo,
  ticket: Readonly<{ id: string; estado: string; cargadoAParteId: string | null }>,
): Promise<ImporteJson | null> {
  if (ticket.cargadoAParteId === null || ticket.estado === "ANULADO") return null;
  const importe =
    ticket.estado === "COBRADO"
      ? await tx.saldadoDeVentas.asignadoPorNotas(contexto.empresaId, ticket.id)
      : (await tx.saldadoDeVentas.deLosTickets(contexto.empresaId, [ticket.id])).get(ticket.id)
          ?.cobrado;
  if (importe === undefined) return null;
  const json = importeAJson(importe);
  return json.monto === CERO ? null : json;
}
