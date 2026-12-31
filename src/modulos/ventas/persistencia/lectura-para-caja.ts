import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { EstadoDeTicket } from "../dominio/estados";
import { esUuid } from "../dominio/identificadores";
import type { VentasDb } from "./esquema";

/** Lo que la planilla de cobros de caja muestra de un ticket, y los comprobantes del sistema que lo facturaron (todos; cuál vale lo decide fiscal). */
export type TicketParaLaPlanillaDeCobros = Readonly<{
  id: string;
  numero: number;
  estado: EstadoDeTicket;
  /** El total del ejemplar vigente, en texto decimal; cero si está anulado (la misma regla que el cierre del día). */
  total: string;
  comprobanteIds: readonly string[];
}>;

export interface LecturaDeTicketsParaCaja {
  /** Una sola consulta; un ticket de otra empresa o inexistente no figura. */
  deLosTickets(
    empresa: EmpresaId,
    ticketIds: readonly string[],
  ): Promise<readonly TicketParaLaPlanillaDeCobros[]>;
}

type Fila = Readonly<{
  id: string;
  numero: number | string;
  estado: EstadoDeTicket;
  total: string;
  comprobantes: readonly string[];
}>;

export function crearLecturaDeTicketsParaCaja(db: Kysely<VentasDb>): LecturaDeTicketsParaCaja {
  return {
    async deLosTickets(empresa, ticketIds) {
      const validos = [...new Set(ticketIds)].filter(esUuid);
      if (validos.length === 0) return [];
      const filas = await sql<Fila>`
        select t.id, t.numero, t.estado,
               (case when t.estado = 'ANULADO' then 0::numeric(18,2) else ev.total end)::text as total,
               coalesce((select json_agg(d.comprobante_id order by d.intento) from documento_de_ticket d
                          where d.empresa_id = t.empresa_id and d.ticket_id = t.id), '[]'::json) as comprobantes
          from ticket t
          join ticket_ejemplar ev on ev.empresa_id = t.empresa_id and ev.ticket_id = t.id and ev.numero_de_ejemplar = t.ejemplar_vigente
         where t.empresa_id = ${empresa} and t.id = any(${validos}::uuid[])`.execute(db);
      return filas.rows.map((f) => ({
        id: f.id,
        numero: Number(f.numero),
        estado: f.estado,
        total: f.total,
        comprobanteIds: f.comprobantes,
      }));
    },
  };
}
