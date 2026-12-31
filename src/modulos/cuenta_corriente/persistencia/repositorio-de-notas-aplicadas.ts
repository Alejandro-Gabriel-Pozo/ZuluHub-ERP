import type { Kysely } from "kysely";
import { sql } from "kysely";
import { importeDesdeTexto, importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  esUuidCanonico,
  type EmpresaId,
  type PersonaId,
} from "../../../primitivas/identificadores/marca";
import type { CuentaDelClienteDb } from "./esquema";

export type MotivoSinEfecto =
  | "SIN_TICKET"
  | "SIN_CARGO_A_CUENTA"
  | "NADA_QUE_ASIGNAR"
  | "NOTA_RECHAZADA"
  | "NOTA_DESCARTADA"
  /** La factura que corrige ya fue reemplazada por otra del mismo ticket: no toca la deuda de la nueva. */
  | "FACTURA_REEMPLAZADA";

export type NotaAplicadaDelTicket = Readonly<{
  comprobanteId: string;
  asignado: Importe;
  asientoId: string | null;
  excedenteAsientoId: string | null;
}>;

export type NotaAplicadaNueva = Readonly<{
  empresa: EmpresaId;
  comprobanteId: string;
  resultado: "APLICADA" | "SIN_EFECTO";
  motivoSinEfecto: MotivoSinEfecto | null;
  ticketId: string | null;
  /** La factura cargada a cuenta que corrige la nota (0210); `null` si cita un ticket o no tiene efecto. */
  facturaId: string | null;
  asignado: Importe;
  imputado: Importe;
  excedente: Importe;
  asientoId: string | null;
  excedenteAsientoId: string | null;
  aplicadaPor: PersonaId;
  aplicadaEn: Date;
}>;

export type NotaAplicadaGuardada = Readonly<{
  comprobanteId: string;
  resultado: "APLICADA" | "SIN_EFECTO";
  ticketId: string | null;
  asignado: Importe;
}>;

/**
 * Persistencia de la marca «esta nota de crédito ya se aplicó a la cuenta del cliente» (0199, C1): solo inserción (disparadores de la base, también para el dueño). Todo filtra por la empresa.
 * La única por (empresa, comprobante) es el árbitro de dos aplicaciones a la vez: una inserta y la otra choca.
 */
export interface RepositorioDeNotasAplicadas {
  /** La marca de esa nota, si la hay. */
  deLaNota(empresa: EmpresaId, comprobanteId: string): Promise<NotaAplicadaGuardada | null>;
  /** De esos comprobantes, los que ya tienen marca (APLICADA o SIN_EFECTO), en minúscula. */
  yaMarcadas(empresa: EmpresaId, comprobanteIds: readonly string[]): Promise<ReadonlySet<string>>;
  /** Σ de lo asignado a la cuenta del cliente por las notas APLICADAS de ese ticket (cero si ninguna). */
  asignadoDelTicket(empresa: EmpresaId, ticketId: string): Promise<Importe>;
  /** Las marcas APLICADAS del ticket, con sus asientos (en orden de aplicación). */
  aplicadasDelTicket(
    empresa: EmpresaId,
    ticketId: string,
  ): Promise<readonly NotaAplicadaDelTicket[]>;
  /** Σ de lo asignado a la cuenta del cliente por las notas APLICADAS de esa factura cargada (cero si ninguna). */
  asignadoDeLaFactura(empresa: EmpresaId, facturaId: string): Promise<Importe>;
  /** Los asientos de saldo a favor (el excedente) que dejaron las notas APLICADAS de ese ticket. */
  excedentesDelTicket(empresa: EmpresaId, ticketId: string): Promise<readonly string[]>;
  insertar(nueva: NotaAplicadaNueva): Promise<void>;
}

export function crearRepositorioDeNotasAplicadas(
  db: Kysely<CuentaDelClienteDb>,
): RepositorioDeNotasAplicadas {
  return {
    async deLaNota(empresa, comprobanteId) {
      if (!esUuidCanonico(comprobanteId)) return null;
      const f = await db
        .selectFrom("nota_de_credito_aplicada_a_cuenta")
        .select([
          "comprobante_id",
          "resultado",
          "ticket_id",
          sql<string>`asignado::text`.as("asignado"),
        ])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            comprobanteId: f.comprobante_id,
            resultado: f.resultado,
            ticketId: f.ticket_id,
            asignado: importeDesdeTexto(ARS, f.asignado),
          };
    },

    async yaMarcadas(empresa, comprobanteIds) {
      const validos = comprobanteIds.filter(esUuidCanonico);
      if (validos.length === 0) return new Set();
      const filas = await db
        .selectFrom("nota_de_credito_aplicada_a_cuenta")
        .select("comprobante_id")
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "in", validos)
        .execute();
      return new Set(filas.map((f) => f.comprobante_id.toLowerCase()));
    },

    async asignadoDelTicket(empresa, ticketId) {
      if (!esUuidCanonico(ticketId)) return importeDesdeTexto(ARS, "0.00");
      const f = await db
        .selectFrom("nota_de_credito_aplicada_a_cuenta")
        .select(sql<string>`coalesce(sum(asignado), 0)::text`.as("total"))
        .where("empresa_id", "=", empresa)
        .where("ticket_id", "=", ticketId)
        .where("resultado", "=", "APLICADA")
        .executeTakeFirstOrThrow();
      return importeDesdeTexto(ARS, f.total);
    },

    async aplicadasDelTicket(empresa, ticketId) {
      if (!esUuidCanonico(ticketId)) return [];
      const filas = await db
        .selectFrom("nota_de_credito_aplicada_a_cuenta")
        .select([
          "comprobante_id",
          sql<string>`asignado::text`.as("asignado"),
          "asiento_id",
          "excedente_asiento_id",
        ])
        .where("empresa_id", "=", empresa)
        .where("ticket_id", "=", ticketId)
        .where("resultado", "=", "APLICADA")
        .orderBy("id")
        .execute();
      return filas.map((f) => ({
        comprobanteId: f.comprobante_id,
        asignado: importeDesdeTexto(ARS, f.asignado),
        asientoId: f.asiento_id,
        excedenteAsientoId: f.excedente_asiento_id,
      }));
    },

    async asignadoDeLaFactura(empresa, facturaId) {
      if (!esUuidCanonico(facturaId)) return importeDesdeTexto(ARS, "0.00");
      const f = await db
        .selectFrom("nota_de_credito_aplicada_a_cuenta")
        .select(sql<string>`coalesce(sum(asignado), 0)::text`.as("total"))
        .where("empresa_id", "=", empresa)
        .where("factura_id", "=", facturaId)
        .where("resultado", "=", "APLICADA")
        .executeTakeFirstOrThrow();
      return importeDesdeTexto(ARS, f.total);
    },

    async excedentesDelTicket(empresa, ticketId) {
      if (!esUuidCanonico(ticketId)) return [];
      const filas = await db
        .selectFrom("nota_de_credito_aplicada_a_cuenta")
        .select("excedente_asiento_id")
        .where("empresa_id", "=", empresa)
        .where("ticket_id", "=", ticketId)
        .where("resultado", "=", "APLICADA")
        .execute();
      return filas.flatMap((f) =>
        f.excedente_asiento_id === null ? [] : [f.excedente_asiento_id],
      );
    },

    async insertar(nueva) {
      await db
        .insertInto("nota_de_credito_aplicada_a_cuenta")
        .values({
          empresa_id: nueva.empresa,
          comprobante_id: nueva.comprobanteId,
          resultado: nueva.resultado,
          motivo_sin_efecto: nueva.motivoSinEfecto,
          ticket_id: nueva.ticketId,
          factura_id: nueva.facturaId,
          asignado: importeATexto(nueva.asignado),
          imputado: importeATexto(nueva.imputado),
          excedente: importeATexto(nueva.excedente),
          asiento_id: nueva.asientoId,
          excedente_asiento_id: nueva.excedenteAsientoId,
          aplicada_por: nueva.aplicadaPor,
          aplicada_en: nueva.aplicadaEn,
        })
        .execute();
    },
  };
}
