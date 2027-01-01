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
  /** De esos cobros (de la empresa), los que tienen un vínculo vigente con un comprobante cargado: solo lectura, para que caja sepa cuáles no puede anular sin desvincular antes. */
  cobrosConVinculoVigente(
    empresa: EmpresaId,
    cobroIds: readonly string[],
  ): Promise<ReadonlySet<string>>;
  /** Los tickets de esos cobros (los de un ingreso de dinero no tienen). */
  ticketsDeLosCobros(empresa: EmpresaId, cobroIds: readonly string[]): Promise<readonly string[]>;
  /** ¿Algún cobro del ticket está en un vínculo vigente? (con uno alcanza para que la venta ya figure en una factura cargada). */
  tieneCobroVinculado(empresa: EmpresaId, ticketId: string): Promise<boolean>;
  /** De esos tickets, los que tienen al menos un cobro vinculado a un comprobante cargado vigente Y todos sus cobros sin anular vinculados (salen de «Pendientes de facturar»; S6: si falta uno, el ticket se sigue viendo). */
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

    async cobrosConVinculoVigente(empresa, cobroIds) {
      const validos = [...new Set(cobroIds.map((id) => id.toLowerCase()))].filter((id) =>
        ES_UUID.test(id),
      );
      if (validos.length === 0) return new Set();
      const filas = await db
        .selectFrom("vinculo_de_cobro_de_venta_cargada")
        .select("cobro_id")
        .distinct()
        .where("empresa_id", "=", empresa)
        .where("vigente", "=", true)
        .where("cobro_id", "in", validos)
        .execute();
      return new Set(filas.map((f) => f.cobro_id));
    },

    async ticketsDeLosCobros(empresa, cobroIds) {
      const validos = cobroIds.filter((id) => ES_UUID.test(id));
      if (validos.length === 0) return [];
      const filas = await db
        .selectFrom("cobro as co")
        .innerJoin("cobranza_de_ticket as ct", (join) =>
          join.onRef("ct.empresa_id", "=", "co.empresa_id").onRef("ct.id", "=", "co.origen_id"),
        )
        .select("ct.ticket_id")
        .distinct()
        .where("co.empresa_id", "=", empresa)
        .where("co.movimiento_id", "in", validos)
        .where("co.origen_tipo", "=", ORIGEN_DEL_COBRO_DE_TICKET)
        .execute();
      return filas.map((f) => f.ticket_id);
    },

    async tieneCobroVinculado(empresa, ticketId) {
      if (!ES_UUID.test(ticketId)) return false;
      const fila = await db
        .selectFrom("cobranza_de_ticket as ct")
        .innerJoin("cobro as co", (join) =>
          join.onRef("co.empresa_id", "=", "ct.empresa_id").onRef("co.origen_id", "=", "ct.id"),
        )
        .innerJoin("vinculo_de_cobro_de_venta_cargada as v", (join) =>
          join
            .onRef("v.empresa_id", "=", "co.empresa_id")
            .onRef("v.cobro_id", "=", "co.movimiento_id"),
        )
        .select("ct.ticket_id")
        .where("ct.empresa_id", "=", empresa)
        .where("ct.ticket_id", "=", ticketId)
        .where("co.origen_tipo", "=", ORIGEN_DEL_COBRO_DE_TICKET)
        .where("v.vigente", "=", true)
        .executeTakeFirst();
      return fila !== undefined;
    },

    async ticketsConVinculoVigente(empresa, ticketIds) {
      const validos = [...new Set(ticketIds)].filter((id) => ES_UUID.test(id));
      if (validos.length === 0) return new Set();
      // Un ticket sale solo si TODOS sus cobros sin anular están en un vínculo vigente (cierra por defecto: si falta alguno, se sigue viendo), en una sola consulta.
      const filas = await db
        .selectFrom("cobranza_de_ticket as ct")
        .innerJoin("cobro as co", (join) =>
          join.onRef("co.empresa_id", "=", "ct.empresa_id").onRef("co.origen_id", "=", "ct.id"),
        )
        .select("ct.ticket_id")
        .distinct()
        .where("ct.empresa_id", "=", empresa)
        .where("ct.ticket_id", "in", validos)
        .where("co.origen_tipo", "=", ORIGEN_DEL_COBRO_DE_TICKET)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("movimiento_caja as an")
                .select("an.id")
                .whereRef("an.empresa_id", "=", "co.empresa_id")
                .whereRef("an.anula_a", "=", "co.movimiento_id"),
            ),
          ),
        )
        .where((eb) =>
          eb.exists(
            eb
              .selectFrom("vinculo_de_cobro_de_venta_cargada as v")
              .select("v.id")
              .whereRef("v.empresa_id", "=", "co.empresa_id")
              .whereRef("v.cobro_id", "=", "co.movimiento_id")
              .where("v.vigente", "=", true),
          ),
        )
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("cobranza_de_ticket as ct2")
                .innerJoin("cobro as co2", (join) =>
                  join
                    .onRef("co2.empresa_id", "=", "ct2.empresa_id")
                    .onRef("co2.origen_id", "=", "ct2.id"),
                )
                .select("co2.movimiento_id")
                .whereRef("ct2.empresa_id", "=", "ct.empresa_id")
                .whereRef("ct2.ticket_id", "=", "ct.ticket_id")
                .where("co2.origen_tipo", "=", ORIGEN_DEL_COBRO_DE_TICKET)
                .where((eb3) =>
                  eb3.not(
                    eb3.exists(
                      eb3
                        .selectFrom("movimiento_caja as an2")
                        .select("an2.id")
                        .whereRef("an2.empresa_id", "=", "co2.empresa_id")
                        .whereRef("an2.anula_a", "=", "co2.movimiento_id"),
                    ),
                  ),
                )
                .where((eb3) =>
                  eb3.not(
                    eb3.exists(
                      eb3
                        .selectFrom("vinculo_de_cobro_de_venta_cargada as v2")
                        .select("v2.id")
                        .whereRef("v2.empresa_id", "=", "co2.empresa_id")
                        .whereRef("v2.cobro_id", "=", "co2.movimiento_id")
                        .where("v2.vigente", "=", true),
                    ),
                  ),
                ),
            ),
          ),
        )
        .execute();
      return new Set(filas.map((f) => f.ticket_id));
    },
  };
}
