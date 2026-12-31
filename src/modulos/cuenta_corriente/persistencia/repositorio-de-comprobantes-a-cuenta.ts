import { sql, type Kysely } from "kysely";
import { importeATexto, importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  esUuidCanonico,
  type EmpresaId,
  type PersonaId,
} from "../../../primitivas/identificadores/marca";
import { CLASE_DEL_CARGO_DE_VENTA, ORIGEN_DEL_CARGO_DE_VENTA } from "../dominio/cargo-de-venta";
import type { CuentaDelClienteDb } from "./esquema";

export type EleccionSobreTickets = "SIN_TICKETS" | "INCLUYE_TICKETS" | "DEUDA_NUEVA";

export type ComprobanteCargadoACuenta = Readonly<{
  empresa: EmpresaId;
  comprobanteId: string;
  /** La deuda que se asienta: el total menos los tickets incluidos. */
  importe: Importe;
  asientoId: string | null;
  eleccion: EleccionSobreTickets;
  ticketsPendientes: number;
  cargadoPor: PersonaId;
  cargadoEn: Date;
}>;

/** Un ticket a cuenta todavía sin facturar: lo que se muestra para elegir (fecha e importe) y la deuda que ya generó. */
export type TicketSinFacturar = Readonly<{
  ticketId: string;
  numero: number;
  /** `YYYY-MM-DD`. */
  fecha: string;
  importe: Importe;
}>;

/** La marca «este comprobante cargado a mano pasó por la cuenta» (0242) y los tickets que incluye. */
export interface RepositorioDeComprobantesACuenta {
  /** La marca de ese comprobante, o `null` si no pasó por la cuenta. Sin `asientoId`: los tickets cubrieron todo. */
  marcaDe(
    empresa: EmpresaId,
    comprobanteId: string,
  ): Promise<Readonly<{ asientoId: string | null }> | null>;
  insertar(marca: ComprobanteCargadoACuenta): Promise<void>;
  /** Los tickets a cuenta de ese cliente en esa sucursal que no están en ninguna factura (ni del sistema ni cargada), del más viejo al más nuevo. */
  ticketsSinFacturar(
    empresa: EmpresaId,
    clienteId: string,
    sucursalId: string,
    /** Los tickets de este comprobante (el que se corrige) cuentan como sin facturar. */
    exceptoComprobanteId?: string | null,
  ): Promise<readonly TicketSinFacturar[]>;
  /** De esos tickets, los que están incluidos en una factura cargada vigente. */
  ticketsEnFactura(empresa: EmpresaId, ticketIds: readonly string[]): Promise<ReadonlySet<string>>;
  /** De esos tickets, en qué factura cargada vigente está cada uno (ticket → comprobante); el que no está no figura. */
  facturaCargadaDeLosTickets(
    empresa: EmpresaId,
    ticketIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
  incluirTickets(
    empresa: EmpresaId,
    comprobanteId: string,
    tickets: readonly TicketSinFacturar[],
    persona: PersonaId,
    ahora: Date,
  ): Promise<void>;
  ticketsIncluidos(empresa: EmpresaId, comprobanteId: string): Promise<readonly string[]>;
  soltarTickets(
    empresa: EmpresaId,
    comprobanteId: string,
    persona: PersonaId,
    ahora: Date,
  ): Promise<void>;
}

export function crearRepositorioDeComprobantesACuenta(
  db: Kysely<CuentaDelClienteDb>,
): RepositorioDeComprobantesACuenta {
  return {
    async marcaDe(empresa, comprobanteId) {
      if (!esUuidCanonico(comprobanteId)) return null;
      const f = await db
        .selectFrom("comprobante_cargado_a_cuenta")
        .select("asiento_id")
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .executeTakeFirst();
      return f === undefined ? null : { asientoId: f.asiento_id };
    },

    async insertar(m) {
      await db
        .insertInto("comprobante_cargado_a_cuenta")
        .values({
          empresa_id: m.empresa,
          comprobante_id: m.comprobanteId,
          importe: importeATexto(m.importe),
          asiento_id: m.asientoId,
          eleccion: m.eleccion,
          tickets_pendientes: m.ticketsPendientes,
          cargado_por: m.cargadoPor,
          cargado_en: m.cargadoEn,
        })
        .execute();
    },

    async ticketsSinFacturar(empresa, clienteId, sucursalId, exceptoComprobanteId) {
      const excepto =
        exceptoComprobanteId !== null &&
        exceptoComprobanteId !== undefined &&
        esUuidCanonico(exceptoComprobanteId)
          ? exceptoComprobanteId
          : null;
      if (!esUuidCanonico(clienteId) || !esUuidCanonico(sucursalId)) return [];
      const filas = await db
        .selectFrom("ticket as t")
        .innerJoin("asiento_de_saldo as a", (j) =>
          j.onRef("a.empresa_id", "=", "t.empresa_id").onRef("a.origen_id", "=", "t.id"),
        )
        .innerJoin("saldo_de_asiento as s", (j) =>
          j.onRef("s.empresa_id", "=", "a.empresa_id").onRef("s.asiento_id", "=", "a.id"),
        )
        .select([
          "t.id",
          "t.numero",
          sql<string>`t.fecha_negocio::text`.as("fecha"),
          sql<string>`a.importe::text`.as("importe"),
        ])
        .where("t.empresa_id", "=", empresa)
        .where("t.sucursal_id", "=", sucursalId)
        .where("t.cargado_a_parte_id", "=", clienteId)
        .where("t.estado", "<>", "ANULADO")
        .where("a.origen_tipo", "=", ORIGEN_DEL_CARGO_DE_VENTA)
        .where("a.clase", "=", CLASE_DEL_CARGO_DE_VENTA)
        .where("a.naturaleza", "=", "ORIGINAL")
        .where("a.parte_id", "=", clienteId)
        .where("s.anulado", "=", false)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("documento_de_ticket as d")
                .select("d.ticket_id")
                .whereRef("d.empresa_id", "=", "t.empresa_id")
                .whereRef("d.ticket_id", "=", "t.id")
                .where("d.vigente", "=", true),
            ),
          ),
        )
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("ticket_de_comprobante_cargado as v")
                .select("v.ticket_id")
                .whereRef("v.empresa_id", "=", "t.empresa_id")
                .whereRef("v.ticket_id", "=", "t.id")
                .where("v.vigente", "=", true)
                .$if(excepto !== null, (q) => q.where("v.comprobante_id", "<>", excepto as string)),
            ),
          ),
        )
        .orderBy("t.fecha_negocio")
        .orderBy("t.numero")
        .execute();
      return filas.map((f) => ({
        ticketId: f.id,
        numero: f.numero,
        fecha: f.fecha,
        importe: importeDesdeTexto(ARS, f.importe),
      }));
    },

    async ticketsEnFactura(empresa, ticketIds) {
      const validos = [...new Set(ticketIds)].filter((id) => esUuidCanonico(id));
      if (validos.length === 0) return new Set();
      const filas = await db
        .selectFrom("ticket_de_comprobante_cargado")
        .select("ticket_id")
        .where("empresa_id", "=", empresa)
        .where("ticket_id", "in", validos)
        .where("vigente", "=", true)
        .execute();
      return new Set(filas.map((f) => f.ticket_id));
    },

    async facturaCargadaDeLosTickets(empresa, ticketIds) {
      const validos = [...new Set(ticketIds)].filter((id) => esUuidCanonico(id));
      if (validos.length === 0) return new Map();
      const filas = await db
        .selectFrom("ticket_de_comprobante_cargado")
        .select(["ticket_id", "comprobante_id"])
        .where("empresa_id", "=", empresa)
        .where("ticket_id", "in", validos)
        .where("vigente", "=", true)
        .execute();
      return new Map(filas.map((f) => [f.ticket_id, f.comprobante_id]));
    },

    async incluirTickets(empresa, comprobanteId, tickets, persona, ahora) {
      // En orden fijo: dos cargas que se pisan toman los tickets en el mismo orden y no se traban entre sí.
      for (const t of [...tickets].sort((a, b) => a.ticketId.localeCompare(b.ticketId))) {
        await db
          .insertInto("ticket_de_comprobante_cargado")
          .values({
            empresa_id: empresa,
            comprobante_id: comprobanteId,
            ticket_id: t.ticketId,
            importe: importeATexto(t.importe),
            vinculado_por: persona,
            vinculado_en: ahora,
          })
          .execute();
      }
    },

    async ticketsIncluidos(empresa, comprobanteId) {
      const filas = await db
        .selectFrom("ticket_de_comprobante_cargado")
        .select("ticket_id")
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .where("vigente", "=", true)
        .execute();
      return filas.map((f) => f.ticket_id);
    },

    async soltarTickets(empresa, comprobanteId, persona, ahora) {
      await db
        .updateTable("ticket_de_comprobante_cargado")
        .set({ vigente: false, soltado_por: persona, soltado_en: ahora })
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .where("vigente", "=", true)
        .execute();
    },
  };
}
