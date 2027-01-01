import {
  reabrirDeudaDelTicketEnTx,
  type TxDeComprobanteACuenta,
} from "../modulos/cuenta_corriente/publico";
import type { DeudaDeLasVentasVinculadas } from "../modulos/venta_sin_emision/publico";
import {
  ticketId,
  type RepositorioDeDocumentos,
  type RepositorioDeTickets,
} from "../modulos/ventas/publico";

/**
 * Vincular el cobro de un ticket a una factura cargada a mano es volver a facturar esa venta: lo que las notas de crédito de su factura anterior habían bajado de la cuenta se vuelve a deber, con la misma función que
 * al facturar de nuevo. Orden de bloqueos (el de facturar y el de la nota): ticket → ficha del cliente → libro. Sin efecto en mostrador y en un ticket sin notas aplicadas.
 */
export type PiezasDeLaDeudaVinculada = Parameters<typeof reabrirDeudaDelTicketEnTx>[0] &
  Pick<TxDeComprobanteACuenta, "cuentasDeClientes"> &
  Readonly<{
    vinculosDeCobros: Readonly<{
      ticketsDeLosCobros(
        empresa: Parameters<DeudaDeLasVentasVinculadas["tomar"]>[0]["empresaId"],
        cobroIds: readonly string[],
      ): Promise<readonly string[]>;
    }>;
    documentos: Pick<RepositorioDeDocumentos, "bloquearTicket">;
    tickets: Pick<RepositorioDeTickets, "obtener">;
  }>;

export function armarDeudaDeLasVentasVinculadas(
  piezas: PiezasDeLaDeudaVinculada,
): DeudaDeLasVentasVinculadas {
  return {
    async tomar(contexto, cobroIds) {
      const ids = [
        ...(await piezas.vinculosDeCobros.ticketsDeLosCobros(contexto.empresaId, cobroIds)),
      ];
      const deCuenta: string[] = [];
      const partes: string[] = [];
      for (const id of ids.sort()) {
        await piezas.documentos.bloquearTicket(contexto.empresaId, ticketId(id));
        const ticket = await piezas.tickets.obtener(contexto.empresaId, ticketId(id));
        if (ticket === null || ticket.cargadoAParteId === null) continue;
        deCuenta.push(id);
        partes.push(ticket.cargadoAParteId);
      }
      for (const parte of [...new Set(partes)].sort()) {
        await piezas.cuentasDeClientes.obtenerPorParteParaActualizar(contexto.empresaId, parte);
      }
      return deCuenta;
    },
    async reabrir(contexto, tickets) {
      for (const id of tickets) {
        const r = await reabrirDeudaDelTicketEnTx(piezas, contexto, { ticketId: id });
        // El libro no debería rechazarlo: se corta todo (ni vínculo ni deuda a medias) y sale como error con su referencia.
        if (!r.ok) throw new Error(`no se pudo volver a cargar la deuda del ticket: ${r.error}`);
      }
    },
  };
}
