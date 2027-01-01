import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { cobranzasConDevolucion } from "../../caja/publico";
import type { TicketId } from "../dominio/identificadores";
import type { TxDeVentas } from "./contrato";
import type { FacturadorDeTickets } from "./puertos-de-facturacion";

type EmpresaDelContexto = ContextoOperativo["empresaId"];

/** Fiscal contesta hasta 100 comprobantes por pregunta (`LIMITE_DE_IDS_DE_VIGENCIA`). */
const COMPROBANTES_POR_PREGUNTA = 100;

/** Dos motivos según quién pregunta: puede anular la devolución, o tiene que pedirlo. */
export type MotivoPorDevolucion = "TICKET_CON_DEVOLUCION" | "TICKET_CON_DEVOLUCION_SIN_PERMISO";

export type TxDeLaDevolucionQueImpide = Parameters<typeof cobranzasConDevolucion>[0] &
  Readonly<{
    documentos: Readonly<{
      delTickets(
        empresa: EmpresaDelContexto,
        tickets: readonly string[],
      ): Promise<readonly Readonly<{ ticketId: TicketId; comprobanteId: string }>[]>;
    }>;
    tickets: Readonly<{
      cobranzasDeCuentaDeLosTickets(
        empresa: EmpresaDelContexto,
        tickets: readonly string[],
      ): Promise<ReadonlyMap<string, string>>;
    }>;
  }>;

/**
 * No se factura de nuevo lo devuelto (decisión del dueño, 31/12/2026): una venta a cuenta que ya tuvo una factura autorizada y anulada con nota de crédito, y tiene CUALQUIER devolución de dinero sin anular
 * (parcial o total: la factura nueva sale por el total del ticket, sin descontar lo devuelto), no se vuelve a facturar. Una factura que ARCA rechazó o que se descartó no cuenta: nunca fue un comprobante.
 * El mostrador queda como estaba (para sumarlo: la condición de cuenta está en `cobranzasDeCuentaDeLosTickets`). Es la ÚNICA regla, por lote: la usan la emisión, `ticketParaFacturar` y «Pendientes de facturar».
 * Lecturas fijas, sin importar cuántos tickets: las cobranzas; solo si hay alguna con devolución, sus documentos y la vigencia (de a 100 comprobantes).
 */
export async function ticketsConDevolucionQueImpide<Tx extends TxDeLaDevolucionQueImpide>(
  tx: Tx,
  facturador: Pick<FacturadorDeTickets<never, Tx>, "vigenciaEnTx"> | undefined,
  contexto: ContextoOperativo,
  tickets: readonly string[],
): Promise<Resultado<ReadonlySet<string>, "FACTURACION_NO_DISPONIBLE" | "SIN_PERMISO">> {
  const { empresaId } = contexto;
  const impedidos = new Set<string>();
  if (tickets.length === 0) return ok(impedidos);
  const cobranzas = await tx.tickets.cobranzasDeCuentaDeLosTickets(empresaId, tickets);
  if (cobranzas.size === 0) return ok(impedidos);
  const devueltas = await cobranzasConDevolucion(tx, empresaId, [...cobranzas.values()]);
  const conDevolucion = [...cobranzas].filter(([, id]) => devueltas.has(id)).map(([t]) => t);
  if (conDevolucion.length === 0) return ok(impedidos);
  const documentos = await tx.documentos.delTickets(empresaId, conDevolucion);
  if (documentos.length === 0) return ok(impedidos);
  if (facturador === undefined) return err("FACTURACION_NO_DISPONIBLE");
  const ticketDe = new Map(documentos.map((d) => [d.comprobanteId, d.ticketId as string]));
  const ids = [...ticketDe.keys()];
  for (let desde = 0; desde < ids.length; desde += COMPROBANTES_POR_PREGUNTA) {
    const vigencia = await facturador.vigenciaEnTx(
      tx,
      contexto,
      ids.slice(desde, desde + COMPROBANTES_POR_PREGUNTA),
    );
    if (!vigencia.ok) {
      return err(vigencia.error === "SIN_PERMISO" ? "SIN_PERMISO" : "FACTURACION_NO_DISPONIBLE");
    }
    for (const v of vigencia.valor) {
      const ticket = ticketDe.get(v.comprobanteId);
      if (v.motivoNoVigente === "ACREDITADO_TOTAL" && ticket !== undefined) impedidos.add(ticket);
    }
  }
  return ok(impedidos);
}

/** La misma regla para UN ticket, con el motivo según quién pregunta. Al emitir se llama con el ticket ya tomado `FOR UPDATE`, el mismo bloqueo que toma devolver: una de las dos gana. */
export async function exigirSinDevolucionParaRefacturar<
  Tx extends TxDeLaDevolucionQueImpide &
    Readonly<{ autorizacion: Pick<TxDeVentas["autorizacion"], "delActor"> }>,
>(
  tx: Tx,
  facturador: Pick<FacturadorDeTickets<never, Tx>, "vigenciaEnTx"> | undefined,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  ticket: Readonly<{ id: TicketId }>,
): Promise<Resultado<null, MotivoPorDevolucion | "FACTURACION_NO_DISPONIBLE" | "SIN_PERMISO">> {
  const impedidos = await ticketsConDevolucionQueImpide(tx, facturador, contexto, [ticket.id]);
  if (!impedidos.ok) return impedidos;
  if (!impedidos.valor.has(ticket.id)) return ok(null);
  const puedeAnular = await exigirAccion(reglas, "devoluciones.registrar", () =>
    tx.autorizacion.delActor(contexto),
  );
  return err(puedeAnular.ok ? "TICKET_CON_DEVOLUCION" : "TICKET_CON_DEVOLUCION_SIN_PERMISO");
}
