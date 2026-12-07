import type { Kysely } from "kysely";
import { esUuidCanonico, type EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentasDb } from "./esquema";

/**
 * Lo que Ventas sabe de un cliente y puede impedir que se lo anonimice (DEC-CLI-001, 06/12/2026): preguntas de sí o no y ids opacos, nunca importes ni datos de la persona. Solo lectura;
 * todo filtra por la empresa (un cliente de otra empresa no tiene tickets) y un texto que no es un UUID no es el id de ningún cliente.
 */
export interface LecturaDePendientesDelCliente {
  /** Si el cliente tiene algún ticket EMITIDO (cerrado y todavía sin cobrar ni anular) cargado a su nombre. */
  hayTicketEmitido(empresa: EmpresaId, parteId: string): Promise<boolean>;
  /**
   * Dónde cayó en caja lo que se le vendió al cliente: las sesiones de caja (`ticket.sesion_de_caja_id`) y los cobros (`aplicacion_de_cobro.cobro_id`, el id del movimiento de caja) de sus
   * tickets no anulados. Ventas no conoce las sesiones: la composición le pregunta a Caja cuáles siguen sin cerrar.
   */
  cajaDeSusTickets(
    empresa: EmpresaId,
    parteId: string,
  ): Promise<Readonly<{ sesiones: readonly string[]; cobros: readonly string[] }>>;
}

export function crearLecturaDePendientesDelCliente(
  db: Kysely<VentasDb>,
): LecturaDePendientesDelCliente {
  return {
    async hayTicketEmitido(empresa, parteId) {
      if (!esUuidCanonico(parteId)) return false;
      const fila = await db
        .selectFrom("ticket")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("cargado_a_parte_id", "=", parteId)
        .where("estado", "=", "EMITIDO")
        .limit(1)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async cajaDeSusTickets(empresa, parteId) {
      if (!esUuidCanonico(parteId)) return { sesiones: [], cobros: [] };
      const sesiones = await db
        .selectFrom("ticket")
        .select("sesion_de_caja_id")
        .distinct()
        .where("empresa_id", "=", empresa)
        .where("cargado_a_parte_id", "=", parteId)
        .where("estado", "<>", "ANULADO")
        .where("sesion_de_caja_id", "is not", null)
        .execute();
      const cobros = await db
        .selectFrom("ticket as t")
        .innerJoin("cobranza_de_ticket as c", (j) =>
          j.onRef("c.ticket_id", "=", "t.id").onRef("c.empresa_id", "=", "t.empresa_id"),
        )
        .innerJoin("aplicacion_de_cobro as a", (j) =>
          j.onRef("a.cobranza_id", "=", "c.id").onRef("a.empresa_id", "=", "c.empresa_id"),
        )
        .select("a.cobro_id")
        .distinct()
        .where("t.empresa_id", "=", empresa)
        .where("t.cargado_a_parte_id", "=", parteId)
        .where("t.estado", "<>", "ANULADO")
        .execute();
      return {
        sesiones: sesiones.flatMap((f) =>
          f.sesion_de_caja_id === null ? [] : [f.sesion_de_caja_id],
        ),
        cobros: cobros.map((f) => f.cobro_id),
      };
    },
  };
}
