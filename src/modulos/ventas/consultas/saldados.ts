import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, type ImporteJson, restar } from "../../../primitivas/dinero/importe";
import { anulacionSegunNotas } from "../casos-de-uso/anulacion-con-notas";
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
 * Lo que se anticipa ANTES de anular una venta a cuenta (dueño, 26/12/2026):
 * - `quedaAFavorAlAnular`: lo que le queda a favor. Cobrada en la caja, lo que las notas dejaron a favor; si no, lo pagado desde la cuenta; menos lo que ya se usó de ese saldo (entonces sale además `yaPagadoAlAnular`, DEC-VEN-174). No sale si las notas cubren solo una parte (la
 *   anulación se rechaza) ni si ese saldo a favor ya se usó entero, ni con una compensación vigente (anular pide deshacerla antes).
 * - `sinDevolucionAlAnular`: cobrada en la caja y con notas en la cuenta, anular no devuelve plata (ya está a favor, o se rechaza), aunque el aviso no salga.
 */
export async function anticipoDeLaAnulacion(
  tx: Readonly<{ saldadoDeVentas: SaldadoDeVentas }>,
  contexto: ContextoOperativo,
  ticket: Readonly<{ id: string; estado: string; cargadoAParteId: string | null }>,
  cobranzaId: string | null,
) {
  if (ticket.cargadoAParteId === null || ticket.estado === "ANULADO") return {};
  const cobrado = ticket.estado === "COBRADO";
  const notas = await tx.saldadoDeVentas.notasParaAnular(
    contexto.empresaId,
    ticket.id,
    cobrado ? cobranzaId : null,
  );
  const segun = anulacionSegunNotas(notas.asignado, notas.porCancelar);
  const sinDevolucion =
    cobrado && segun !== "SIN_NOTAS" ? { sinDevolucionAlAnular: true as const } : {};
  // Solo con las notas ya aplicadas existe un saldo a favor que se pudo haber usado.
  const sinUsar = segun === "YA_CANCELADA" ? notas.creditoSinUsar : null;
  const usado = sinUsar !== null && importeAJson(sinUsar).monto === CERO;
  if (segun === "PARCIAL" || usado) return sinDevolucion;
  const saldado = (await tx.saldadoDeVentas.deLosTickets(contexto.empresaId, [ticket.id])).get(
    ticket.id,
  );
  // La misma condición con la que `anularTicket` corta la venta compensada.
  const compensada = saldado !== undefined && importeAJson(saldado.compensado).monto !== CERO;
  if (segun === "SIN_NOTAS" && compensada) return sinDevolucion;
  const importe = cobrado ? notas.asignado : saldado?.cobrado;
  if (importe === undefined) return sinDevolucion;
  const pagado = importeAJson(importe);
  if (pagado.monto === CERO) return sinDevolucion;
  return sinUsar !== null && restar(sinUsar, importe).unidades < 0n
    ? {
        ...sinDevolucion,
        quedaAFavorAlAnular: importeAJson(sinUsar),
        yaPagadoAlAnular: pagado,
      }
    : { ...sinDevolucion, quedaAFavorAlAnular: pagado };
}
