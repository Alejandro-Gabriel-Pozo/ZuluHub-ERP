import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { AgenciasDb } from "./esquema";

export type Liquidacion = Readonly<{
  id: string;
  sucursalId: string;
  agenciaId: string;
  moneda: string;
  importeCalculado: string;
  importe: string;
  motivoDeAjuste: string | null;
  huella: string;
  liquidadaPor: string;
  liquidadaEn: Date;
  anuladaPor: string | null;
  anuladaEn: Date | null;
  motivoDeAnulacion: string | null;
}>;

export type RenglonDeLiquidacion = Readonly<{
  liquidacionId: string;
  asignacionId: string;
  estadiaId: string;
  base: string;
  porcentaje: string;
  comision: string;
}>;

export type RepositorioDeLiquidaciones = Readonly<{
  porId(empresa: EmpresaId, id: string): Promise<Liquidacion | null>;
  /** Tomada `FOR UPDATE`: dos anulaciones a la vez se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<Liquidacion | null>;
  /** Las de las sucursales dadas (`null` = todas), de la más nueva a la más vieja. */
  listar(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
    tope: number,
  ): Promise<readonly Liquidacion[]>;
  renglones(
    empresa: EmpresaId,
    liquidacionIds: readonly string[],
  ): Promise<readonly RenglonDeLiquidacion[]>;
  /** `false` si ya hay una liquidación con ese id (no escribe). */
  insertar(
    empresa: EmpresaId,
    alta: Omit<
      Liquidacion,
      "moneda" | "liquidadaPor" | "anuladaPor" | "anuladaEn" | "motivoDeAnulacion"
    > &
      Readonly<{ por: string }>,
  ): Promise<boolean>;
  insertarRenglones(
    empresa: EmpresaId,
    sucursalId: string,
    renglones: readonly RenglonDeLiquidacion[],
  ): Promise<void>;
  /** Marca la anulación y deja sus renglones sin vigencia. `false` si ya estaba anulada. */
  anular(
    empresa: EmpresaId,
    id: string,
    hecho: Readonly<{ por: string; en: Date; motivo: string }>,
  ): Promise<boolean>;
}>;

const COLUMNAS = [
  "id",
  "sucursal_id",
  "agencia_id",
  "moneda",
  "importe_calculado",
  "importe",
  "motivo_de_ajuste",
  "huella",
  "liquidada_por",
  "liquidada_en",
  "anulada_por",
  "anulada_en",
  "motivo_de_anulacion",
] as const;

export function crearRepositorioDeLiquidaciones(
  db: Kysely<AgenciasDb>,
): RepositorioDeLiquidaciones {
  const base = (empresa: EmpresaId) =>
    db.selectFrom("liquidacion_de_agencia").select(COLUMNAS).where("empresa_id", "=", empresa);
  type Fila = Awaited<ReturnType<ReturnType<typeof base>["execute"]>>[number];
  const leer = (f: Fila): Liquidacion => ({
    id: f.id,
    sucursalId: f.sucursal_id,
    agenciaId: f.agencia_id,
    moneda: f.moneda,
    importeCalculado: f.importe_calculado,
    importe: f.importe,
    motivoDeAjuste: f.motivo_de_ajuste,
    huella: f.huella,
    liquidadaPor: f.liquidada_por,
    liquidadaEn: f.liquidada_en,
    anuladaPor: f.anulada_por,
    anuladaEn: f.anulada_en,
    motivoDeAnulacion: f.motivo_de_anulacion,
  });
  const uno = (f: Fila | undefined) => (f === undefined ? null : leer(f));

  return {
    async porId(empresa, id) {
      return uno(await base(empresa).where("id", "=", id).executeTakeFirst());
    },
    async bloquear(empresa, id) {
      return uno(await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst());
    },
    async listar(empresa, sucursales, tope) {
      if (sucursales !== null && sucursales.length === 0) return [];
      let q = base(empresa);
      if (sucursales !== null) q = q.where("sucursal_id", "in", [...sucursales]);
      const filas = await q.orderBy("liquidada_en", "desc").orderBy("id").limit(tope).execute();
      return filas.map(leer);
    },
    async renglones(empresa, liquidacionIds) {
      if (liquidacionIds.length === 0) return [];
      const filas = await db
        .selectFrom("renglon_de_liquidacion_de_agencia")
        .select([
          "liquidacion_id",
          "asignacion_id",
          "estadia_id",
          "base",
          "porcentaje",
          "comision_calculada",
        ])
        .where("empresa_id", "=", empresa)
        .where("liquidacion_id", "in", [...liquidacionIds])
        .orderBy("estadia_id")
        .execute();
      return filas.map((f) => ({
        liquidacionId: f.liquidacion_id,
        asignacionId: f.asignacion_id,
        estadiaId: f.estadia_id,
        base: f.base,
        porcentaje: f.porcentaje,
        comision: f.comision_calculada,
      }));
    },
    async insertar(empresa, l) {
      const r = await db
        .insertInto("liquidacion_de_agencia")
        .values({
          id: l.id,
          empresa_id: empresa,
          sucursal_id: l.sucursalId,
          agencia_id: l.agenciaId,
          importe_calculado: l.importeCalculado,
          importe: l.importe,
          motivo_de_ajuste: l.motivoDeAjuste,
          huella: l.huella,
          liquidada_por: l.por,
          liquidada_en: l.liquidadaEn,
        })
        .onConflict((c) => c.column("id").doNothing())
        .executeTakeFirst();
      return r.numInsertedOrUpdatedRows === 1n;
    },
    async insertarRenglones(empresa, sucursalId, renglones) {
      await db
        .insertInto("renglon_de_liquidacion_de_agencia")
        .values(
          renglones.map((r) => ({
            empresa_id: empresa,
            sucursal_id: sucursalId,
            liquidacion_id: r.liquidacionId,
            asignacion_id: r.asignacionId,
            estadia_id: r.estadiaId,
            base: r.base,
            porcentaje: r.porcentaje,
            comision_calculada: r.comision,
          })),
        )
        // Como en las asignaciones: una liquidación a la vez de la misma habitación se reintenta y ve la otra.
        .onConflict((c) => c.doNothing())
        .execute();
    },
    async anular(empresa, id, hecho) {
      const r = await db
        .updateTable("liquidacion_de_agencia")
        .set({ anulada_por: hecho.por, anulada_en: hecho.en, motivo_de_anulacion: hecho.motivo })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("anulada_en", "is", null)
        .executeTakeFirst();
      if (r.numUpdatedRows !== 1n) return false;
      await db
        .updateTable("renglon_de_liquidacion_de_agencia")
        .set({ vigente: false })
        .where("empresa_id", "=", empresa)
        .where("liquidacion_id", "=", id)
        .where("vigente", "=", true)
        .execute();
      return true;
    },
  };
}
