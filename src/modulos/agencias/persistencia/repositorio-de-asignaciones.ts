import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { AgenciasDb } from "./esquema";

export type Asignacion = Readonly<{
  id: string;
  sucursalId: string;
  agenciaId: string;
  estadiaId: string;
  porcentaje: string;
}>;

export type RepositorioDeAsignaciones = Readonly<{
  /** La vigente de esa habitación, o `null`. */
  vigente(empresa: EmpresaId, estadiaId: string): Promise<Asignacion | null>;
  /** Las vigentes de esas habitaciones. */
  vigentesDeEstadias(
    empresa: EmpresaId,
    estadiaIds: readonly string[],
  ): Promise<readonly Asignacion[]>;
  /** Las vigentes de una agencia en una sucursal que todavía no se liquidaron. */
  sinLiquidar(
    empresa: EmpresaId,
    agenciaId: string,
    sucursalId: string,
  ): Promise<readonly Asignacion[]>;
  /** Cuántas habitaciones vigentes y sin liquidar tiene cada agencia (de las sucursales dadas; `null` = todas). */
  contarSinLiquidar(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
  ): Promise<ReadonlyMap<string, number>>;
  insertar(
    empresa: EmpresaId,
    alta: Readonly<{
      sucursalId: string;
      agenciaId: string;
      estadiaId: string;
      porcentaje: string;
      por: string;
      en: Date;
    }>,
  ): Promise<string>;
  /** `false` si ya no estaba vigente. */
  quitar(
    empresa: EmpresaId,
    id: string,
    hecho: Readonly<{ por: string; en: Date }>,
  ): Promise<boolean>;
}>;

const COLUMNAS = ["id", "sucursal_id", "agencia_id", "estadia_id", "porcentaje"] as const;

export function crearRepositorioDeAsignaciones(db: Kysely<AgenciasDb>): RepositorioDeAsignaciones {
  const vigentes = (empresa: EmpresaId) =>
    db
      .selectFrom("agencia_en_reserva")
      .select(COLUMNAS)
      .where("empresa_id", "=", empresa)
      .where("quitada_en", "is", null);
  type Fila = Awaited<ReturnType<ReturnType<typeof vigentes>["execute"]>>[number];
  const leer = (f: Fila): Asignacion => ({
    id: f.id,
    sucursalId: f.sucursal_id,
    agenciaId: f.agencia_id,
    estadiaId: f.estadia_id,
    porcentaje: f.porcentaje,
  });

  return {
    async vigente(empresa, estadiaId) {
      const fila = await vigentes(empresa).where("estadia_id", "=", estadiaId).executeTakeFirst();
      return fila === undefined ? null : leer(fila);
    },
    async vigentesDeEstadias(empresa, estadiaIds) {
      if (estadiaIds.length === 0) return [];
      return (
        await vigentes(empresa)
          .where("estadia_id", "in", [...estadiaIds])
          .execute()
      ).map(leer);
    },
    async sinLiquidar(empresa, agenciaId, sucursalId) {
      const filas = await vigentes(empresa)
        .where("agencia_id", "=", agenciaId)
        .where("sucursal_id", "=", sucursalId)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("renglon_de_liquidacion_de_agencia as r")
                .select("r.id")
                .whereRef("r.empresa_id", "=", "agencia_en_reserva.empresa_id")
                .whereRef("r.estadia_id", "=", "agencia_en_reserva.estadia_id")
                .where("r.vigente", "=", true),
            ),
          ),
        )
        .orderBy("estadia_id")
        .execute();
      return filas.map(leer);
    },
    async contarSinLiquidar(empresa, sucursales) {
      if (sucursales !== null && sucursales.length === 0) return new Map();
      let q = db
        .selectFrom("agencia_en_reserva as a")
        .select((eb) => ["a.agencia_id", eb.fn.countAll<string>().as("cuantas")])
        .where("a.empresa_id", "=", empresa)
        .where("a.quitada_en", "is", null)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("renglon_de_liquidacion_de_agencia as r")
                .select("r.id")
                .whereRef("r.empresa_id", "=", "a.empresa_id")
                .whereRef("r.estadia_id", "=", "a.estadia_id")
                .where("r.vigente", "=", true),
            ),
          ),
        )
        .groupBy("a.agencia_id");
      if (sucursales !== null) q = q.where("a.sucursal_id", "in", [...sucursales]);
      return new Map((await q.execute()).map((f) => [f.agencia_id, Number(f.cuantas)]));
    },
    async insertar(empresa, a) {
      const fila = await db
        .insertInto("agencia_en_reserva")
        .values({
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          agencia_id: a.agenciaId,
          estadia_id: a.estadiaId,
          porcentaje: a.porcentaje,
          asignada_por: a.por,
          asignada_en: a.en,
        })
        // Si otra transacción puso una a la vez, el índice único choca: con `ON CONFLICT` la base (serializable) lo informa como fallo de serialización y se reintenta, en vez de un error crudo.
        .onConflict((c) => c.doNothing())
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },
    async quitar(empresa, id, hecho) {
      const r = await db
        .updateTable("agencia_en_reserva")
        .set({ quitada_por: hecho.por, quitada_en: hecho.en })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("quitada_en", "is", null)
        .executeTakeFirst();
      return r.numUpdatedRows === 1n;
    },
  };
}
