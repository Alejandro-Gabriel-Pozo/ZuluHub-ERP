import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { devueltoDeLaCobranza } from "../../caja/publico";
import type { TicketId } from "../dominio/identificadores";
import type { FacturadorDeTickets } from "./puertos-de-facturacion";

type Documentos = Readonly<{
  delTicket(
    empresa: ContextoOperativo["empresaId"],
    ticket: TicketId,
  ): Promise<readonly Readonly<{ comprobanteId: string }>[]>;
}>;

export type TxDeLaDevolucionQueImpide = Parameters<typeof devueltoDeLaCobranza>[0] &
  Readonly<{
    documentos: Documentos;
    tickets: Readonly<{
      cobranzaDeTicket(
        empresa: ContextoOperativo["empresaId"],
        ticket: TicketId,
      ): Promise<Readonly<{ id: string }> | null>;
    }>;
  }>;

/**
 * No se factura de nuevo lo devuelto (decisión del dueño, 31/12/2026): una venta a cuenta que ya tuvo una factura autorizada y anulada con nota de crédito, y tiene CUALQUIER devolución de dinero sin anular
 * (parcial o total; SUPUESTO (DEC-CCL-072)), no se vuelve a facturar. Una factura que ARCA rechazó o que se descartó no cuenta: nunca fue un comprobante. El mostrador queda como estaba (para sumarlo: sacar la
 * condición del cliente). Se pregunta con el ticket ya tomado `FOR UPDATE`, el mismo bloqueo que toma devolver: una de las dos gana. Lo usan la emisión y `ticketParaFacturar`.
 */
export async function exigirSinDevolucionParaRefacturar<Tx extends TxDeLaDevolucionQueImpide>(
  tx: Tx,
  facturador: Pick<FacturadorDeTickets<never, Tx>, "vigenciaEnTx"> | undefined,
  contexto: ContextoOperativo,
  ticket: Readonly<{ id: TicketId; cargadoAParteId: string | null }>,
): Promise<Resultado<null, "TICKET_CON_DEVOLUCION" | "FACTURACION_NO_DISPONIBLE" | "SIN_PERMISO">> {
  if (ticket.cargadoAParteId === null) return ok(null);
  const { empresaId } = contexto;
  const documentos = await tx.documentos.delTicket(empresaId, ticket.id);
  if (documentos.length === 0) return ok(null);
  const cobranza = await tx.tickets.cobranzaDeTicket(empresaId, ticket.id);
  if (cobranza === null) return ok(null);
  const devuelto = await devueltoDeLaCobranza(tx, empresaId, cobranza.id);
  if (devuelto.total.unidades === 0n) return ok(null);
  if (facturador === undefined) return err("FACTURACION_NO_DISPONIBLE");
  const vigencia = await facturador.vigenciaEnTx(
    tx,
    contexto,
    documentos.map((d) => d.comprobanteId),
  );
  if (!vigencia.ok) {
    return err(vigencia.error === "SIN_PERMISO" ? "SIN_PERMISO" : "FACTURACION_NO_DISPONIBLE");
  }
  return vigencia.valor.some((v) => v.motivoNoVigente === "ACREDITADO_TOTAL")
    ? err("TICKET_CON_DEVOLUCION")
    : ok(null);
}
