import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import type { TxDeAbonos } from "./contrato";

export type TxDeLiberarCobro = Pick<TxDeAbonos, "abonos" | "auditoria">;

/**
 * Al anular un ticket (puerto de ventas): si cobraba una cuota, ese cobro se anula (queda el rastro) y la cuota vuelve a estar sin cobrar, en la MISMA transacción, con auditoría de antes y después.
 * Si el ticket no era de una cuota, no hace nada. Sin guard propio: lo exige quien anula el ticket.
 */
export async function liberarCobroDeTicketEnTx(
  tx: TxDeLiberarCobro,
  contexto: ContextoOperativo,
  persona: PersonaId,
  datos: Readonly<{ ticketId: string }>,
): Promise<void> {
  const liberado = await tx.abonos.anularCobroDeTicket(contexto.empresaId, {
    ticketId: datos.ticketId,
    persona,
    ahora: contexto.ahora,
  });
  if (liberado === null) return;
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: persona,
    accion: "CUOTA_LIBERADA",
    entidad: "cuota_de_abono",
    entidadId: liberado.cuotaId,
    antes: { cobrada: true, ticketId: datos.ticketId },
    despues: { cobrada: false, cobroAnulado: liberado.cobroId },
  });
}
