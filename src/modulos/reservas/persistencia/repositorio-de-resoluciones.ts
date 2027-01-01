import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/** Retener o dejar a favor la seña de una cancelada (0312). Parte del repositorio de cobros. */

export type ResolucionDeSena = Readonly<{
  /** El que mandó la pantalla: la clave de idempotencia. */
  id: string;
  sucursalId: string;
  estadiaId: string;
  cobroId: string;
  tipo: "RETENCION" | "A_FAVOR";
  /** Texto decimal en pesos. */
  importe: string;
  propuesto: string;
  motivo: string | null;
  /** El cargo de la penalidad; `null` en A_FAVOR. */
  asientoId: string | null;
  huella: string;
  resueltoPor: string;
  resueltoEn: Date;
}>;

export type ResolucionDeSenaLeida = ResolucionDeSena & Readonly<{ anulada: boolean }>;

export type AnulacionDeResolucion = Readonly<{
  id: string;
  resolucionId: string;
  asientoId: string | null;
  motivo: string;
  anuladoPor: string;
  anuladoEn: Date;
}>;

export interface RepositorioDeResoluciones {
  resolucionPorId(empresa: EmpresaId, id: string): Promise<ResolucionDeSenaLeida | null>;
  /** Las resoluciones de una estadía, anuladas incluidas. */
  resolucionesDeLaEstadia(
    empresa: EmpresaId,
    estadiaId: string,
  ): Promise<readonly ResolucionDeSenaLeida[]>;
  /** `resolucionesDeLaEstadia` de varias estadías en una lectura, en el mismo orden. */
  resolucionesDeLasEstadias(
    empresa: EmpresaId,
    estadiaIds: readonly string[],
  ): Promise<readonly ResolucionDeSenaLeida[]>;
  insertarResolucion(empresa: EmpresaId, resolucion: ResolucionDeSena): Promise<void>;
  anulacionDeResolucionPorId(empresa: EmpresaId, id: string): Promise<AnulacionDeResolucion | null>;
  insertarAnulacionDeResolucion(
    empresa: EmpresaId,
    anulacion: AnulacionDeResolucion,
  ): Promise<void>;
}

export function crearRepositorioDeResoluciones(db: Kysely<ReservasDb>): RepositorioDeResoluciones {
  const resoluciones = (empresa: EmpresaId) =>
    db
      .selectFrom("resolucion_de_sena")
      .select((eb) => [
        eb
          .exists(
            eb
              .selectFrom("anulacion_de_resolucion_de_sena as a")
              .select("a.id")
              .whereRef("a.empresa_id", "=", "resolucion_de_sena.empresa_id")
              .whereRef("a.resolucion_id", "=", "resolucion_de_sena.id"),
          )
          .$castTo<boolean>()
          .as("anulada"),
        "id",
        "sucursal_id",
        "estadia_id",
        "cobro_id",
        "tipo",
        sql<string>`importe::text`.as("importe"),
        sql<string>`propuesto::text`.as("propuesto"),
        "motivo",
        "asiento_id",
        "huella",
        "resuelto_por",
        "resuelto_en",
      ])
      .where("empresa_id", "=", empresa);
  type FilaResuelta = Awaited<ReturnType<ReturnType<typeof resoluciones>["execute"]>>[number];
  const aResolucion = (f: FilaResuelta): ResolucionDeSenaLeida => ({
    anulada: f.anulada,
    id: f.id,
    sucursalId: f.sucursal_id,
    estadiaId: f.estadia_id,
    cobroId: f.cobro_id,
    tipo: f.tipo,
    importe: f.importe,
    propuesto: f.propuesto,
    motivo: f.motivo,
    asientoId: f.asiento_id,
    huella: f.huella,
    resueltoPor: f.resuelto_por,
    resueltoEn: f.resuelto_en,
  });
  return {
    async resolucionPorId(empresa, id) {
      const f = await resoluciones(empresa).where("id", "=", id).executeTakeFirst();
      return f === undefined ? null : aResolucion(f);
    },
    async resolucionesDeLaEstadia(empresa, estadiaId) {
      const filas = await resoluciones(empresa)
        .where("estadia_id", "=", estadiaId)
        .orderBy("resuelto_en")
        .orderBy("id")
        .execute();
      return filas.map(aResolucion);
    },
    async resolucionesDeLasEstadias(empresa, estadiaIds) {
      if (estadiaIds.length === 0) return [];
      const filas = await resoluciones(empresa)
        .where("estadia_id", "in", [...estadiaIds])
        .orderBy("resuelto_en")
        .orderBy("id")
        .execute();
      return filas.map(aResolucion);
    },
    async insertarResolucion(empresa, r) {
      await db
        .insertInto("resolucion_de_sena")
        .values({
          id: r.id,
          empresa_id: empresa,
          sucursal_id: r.sucursalId,
          estadia_id: r.estadiaId,
          cobro_id: r.cobroId,
          tipo: r.tipo,
          importe: r.importe,
          propuesto: r.propuesto,
          motivo: r.motivo,
          asiento_id: r.asientoId,
          huella: r.huella,
          resuelto_por: r.resueltoPor,
          resuelto_en: r.resueltoEn,
        })
        .execute();
    },
    async anulacionDeResolucionPorId(empresa, id) {
      const f = await db
        .selectFrom("anulacion_de_resolucion_de_sena")
        .select(["id", "resolucion_id", "asiento_id", "motivo", "anulado_por", "anulado_en"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            id: f.id,
            resolucionId: f.resolucion_id,
            asientoId: f.asiento_id,
            motivo: f.motivo,
            anuladoPor: f.anulado_por,
            anuladoEn: f.anulado_en,
          };
    },
    async insertarAnulacionDeResolucion(empresa, a) {
      await db
        .insertInto("anulacion_de_resolucion_de_sena")
        .values({
          id: a.id,
          empresa_id: empresa,
          resolucion_id: a.resolucionId,
          asiento_id: a.asientoId,
          motivo: a.motivo,
          anulado_por: a.anuladoPor,
          anulado_en: a.anuladoEn,
        })
        .execute();
    },
  };
}
