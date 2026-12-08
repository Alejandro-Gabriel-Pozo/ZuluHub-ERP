import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

/** Un vínculo de un comprobante con un cobro de caja: `importeCubierto` es texto decimal en pesos (`numeric(18,2)`). */
export type VinculoDeCobro = Readonly<{
  id: string;
  comprobanteId: string;
  cobroId: string;
  importeCubierto: string;
  vigente: boolean;
  vinculadoPor: string;
  vinculadoEn: Date;
  desvinculadoPor: string | null;
  desvinculadoEn: Date | null;
  motivoDeDesvinculacion: string | null;
  version: number;
}>;

export type AltaDeVinculo = Readonly<{
  comprobanteId: string;
  cobroId: string;
  importeCubierto: string;
  vinculadoPor: string;
}>;

/**
 * Los vínculos de los comprobantes con los cobros de caja (0157). El alta es `INSERT ... ON CONFLICT DO NOTHING` sobre la única parcial del cobro vigente: dos vínculos a la vez al mismo cobro
 * dejan UNO y quien pierde no recibe fila. Desvincular no borra: marca la fila (quién y por qué; cuándo lo fija la base) y el cobro queda libre. Lo que valida la base al vincular (comprobante registrado, misma
 * sucursal, cobro sin anular, importe) sale como el error de persistencia tipado y el caso de uso lo traduce.
 */
export interface RepositorioDeVinculos {
  /** `undefined` si ese cobro ya tiene un vínculo vigente (no escribe nada). */
  insertar(empresa: EmpresaId, alta: AltaDeVinculo): Promise<VinculoDeCobro | undefined>;
  /** El vínculo vigente de un cobro (en cualquier comprobante), si lo hay. */
  vigenteDelCobro(empresa: EmpresaId, cobroId: string): Promise<VinculoDeCobro | null>;
  /** El vínculo MÁS RECIENTE de ese cobro con ese comprobante (vigente o no), si alguna vez existió. */
  ultimoDelCobroEnElComprobante(
    empresa: EmpresaId,
    comprobanteId: string,
    cobroId: string,
  ): Promise<VinculoDeCobro | null>;
  /** Los vínculos vigentes de un comprobante, por fecha de vínculo. */
  vigentesDelComprobante(
    empresa: EmpresaId,
    comprobanteId: string,
  ): Promise<readonly VinculoDeCobro[]>;
  /** Desvincula el vínculo vigente de ese cobro en ese comprobante; `null` si no hay uno vigente. */
  desvincular(
    empresa: EmpresaId,
    comprobanteId: string,
    cobroId: string,
    persona: string,
    motivo: string,
  ): Promise<VinculoDeCobro | null>;
  /** De esos tickets, los que tienen algún cobro vinculado a un comprobante cargado vigente (salen de «Pendientes de facturar»). */
  ticketsConVinculoVigente(
    empresa: EmpresaId,
    ticketIds: readonly string[],
  ): Promise<ReadonlySet<string>>;
}

const COLUMNAS = [
  "id",
  "comprobante_id",
  "cobro_id",
  sql<string>`importe_cubierto::text`.as("importe_cubierto"),
  "vigente",
  "vinculado_por",
  "vinculado_en",
  "desvinculado_por",
  "desvinculado_en",
  "motivo_de_desvinculacion",
  "version",
] as const;

type Fila = {
  id: string;
  comprobante_id: string;
  cobro_id: string;
  importe_cubierto: string;
  vigente: boolean;
  vinculado_por: string;
  vinculado_en: Date;
  desvinculado_por: string | null;
  desvinculado_en: Date | null;
  motivo_de_desvinculacion: string | null;
  version: number;
};

const aVinculo = (f: Fila): VinculoDeCobro => ({
  id: f.id,
  comprobanteId: f.comprobante_id,
  cobroId: f.cobro_id,
  importeCubierto: f.importe_cubierto,
  vigente: f.vigente,
  vinculadoPor: f.vinculado_por,
  vinculadoEn: f.vinculado_en,
  desvinculadoPor: f.desvinculado_por,
  desvinculadoEn: f.desvinculado_en,
  motivoDeDesvinculacion: f.motivo_de_desvinculacion,
  version: f.version,
});

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORIGEN_DEL_COBRO_DE_TICKET = "ventas.cobranza_de_ticket";

export function crearRepositorioDeVinculos(db: Kysely<VentaSinEmisionDb>): RepositorioDeVinculos {
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("vinculo_de_cobro_de_venta_cargada")
        .values({
          empresa_id: empresa,
          comprobante_id: alta.comprobanteId,
          cobro_id: alta.cobroId,
          importe_cubierto: alta.importeCubierto,
          vinculado_por: alta.vinculadoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aVinculo(fila);
    },

    async vigenteDelCobro(empresa, cobroId) {
      if (!ES_UUID.test(cobroId)) return null;
      const fila = await db
        .selectFrom("vinculo_de_cobro_de_venta_cargada")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("cobro_id", "=", cobroId)
        .where("vigente", "=", true)
        .executeTakeFirst();
      return fila === undefined ? null : aVinculo(fila);
    },

    async ultimoDelCobroEnElComprobante(empresa, comprobanteId, cobroId) {
      if (!ES_UUID.test(cobroId)) return null;
      const fila = await db
        .selectFrom("vinculo_de_cobro_de_venta_cargada")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .where("cobro_id", "=", cobroId)
        .orderBy("vinculado_en", "desc")
        .orderBy("id", "desc")
        .executeTakeFirst();
      return fila === undefined ? null : aVinculo(fila);
    },

    async vigentesDelComprobante(empresa, comprobanteId) {
      const filas = await db
        .selectFrom("vinculo_de_cobro_de_venta_cargada")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .where("vigente", "=", true)
        .orderBy("vinculado_en")
        .orderBy("id")
        .execute();
      return filas.map(aVinculo);
    },

    async desvincular(empresa, comprobanteId, cobroId, persona, motivo) {
      const fila = await db
        .updateTable("vinculo_de_cobro_de_venta_cargada")
        .set({ vigente: false, desvinculado_por: persona, motivo_de_desvinculacion: motivo })
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .where("cobro_id", "=", cobroId)
        .where("vigente", "=", true)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aVinculo(fila);
    },

    async ticketsConVinculoVigente(empresa, ticketIds) {
      const validos = [...new Set(ticketIds)].filter((id) => ES_UUID.test(id));
      if (validos.length === 0) return new Set();
      const filas = await db
        .selectFrom("vinculo_de_cobro_de_venta_cargada as v")
        .innerJoin("cobro as co", (join) =>
          join
            .onRef("co.empresa_id", "=", "v.empresa_id")
            .onRef("co.movimiento_id", "=", "v.cobro_id"),
        )
        .innerJoin("cobranza_de_ticket as ct", (join) =>
          join.onRef("ct.empresa_id", "=", "co.empresa_id").onRef("ct.id", "=", "co.origen_id"),
        )
        .select("ct.ticket_id")
        .distinct()
        .where("v.empresa_id", "=", empresa)
        .where("v.vigente", "=", true)
        .where("co.origen_tipo", "=", ORIGEN_DEL_COBRO_DE_TICKET)
        .where("ct.ticket_id", "in", validos)
        .execute();
      return new Set(filas.map((f) => f.ticket_id));
    },
  };
}
