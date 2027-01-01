import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { devueltoDeLaCobranza } from "../../caja/publico";
import type { TicketId } from "../dominio/identificadores";
import type { TxDeVentas } from "./contrato";
import type { FacturadorDeTickets } from "./puertos-de-facturacion";

type Documentos = Readonly<{
  delTicket(
    empresa: ContextoOperativo["empresaId"],
    ticket: TicketId,
  ): Promise<readonly Readonly<{ comprobanteId: string }>[]>;
}>;

/** Dos motivos según quién pregunta: puede anular la devolución, o tiene que pedirlo. */
export type MotivoPorDevolucion = "TICKET_CON_DEVOLUCION" | "TICKET_CON_DEVOLUCION_SIN_PERMISO";

export type TxDeLaDevolucionQueImpide = Parameters<typeof devueltoDeLaCobranza>[0] &
  Readonly<{
    autorizacion: Pick<TxDeVentas["autorizacion"], "delActor">;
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
 * (parcial o total: la factura nueva sale por el total del ticket, sin descontar lo devuelto), no se vuelve a facturar. Una factura que ARCA rechazó o que se descartó no cuenta: nunca fue un comprobante. El mostrador queda como estaba (para sumarlo: sacar la
 * condición del cliente). Se pregunta con el ticket ya tomado `FOR UPDATE`, el mismo bloqueo que toma devolver: una de las dos gana. Lo usan la emisión y `ticketParaFacturar`.
 */
export async function exigirSinDevolucionParaRefacturar<Tx extends TxDeLaDevolucionQueImpide>(
  tx: Tx,
  facturador: Pick<FacturadorDeTickets<never, Tx>, "vigenciaEnTx"> | undefined,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  ticket: Readonly<{ id: TicketId; cargadoAParteId: string | null }>,
): Promise<Resultado<null, MotivoPorDevolucion | "FACTURACION_NO_DISPONIBLE" | "SIN_PERMISO">> {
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
  if (!vigencia.valor.some((v) => v.motivoNoVigente === "ACREDITADO_TOTAL")) return ok(null);
  const puedeAnular = await exigirAccion(reglas, "devoluciones.registrar", () =>
    tx.autorizacion.delActor(contexto),
  );
  return err(puedeAnular.ok ? "TICKET_CON_DEVOLUCION" : "TICKET_CON_DEVOLUCION_SIN_PERMISO");
}
