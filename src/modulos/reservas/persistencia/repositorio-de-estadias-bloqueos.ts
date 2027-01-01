import { ZONA_DE_ARGENTINA } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import { sql, type Kysely } from "kysely";
import type { ReservasDb } from "./esquema";
import type { EstadiaParaResolver, RepositorioDeEstadiasBloqueos } from "./tipos-de-estadias";

/** Las estadías frente a los bloqueos (0314), aparte de `repositorio-de-estadias.ts` por el largo del archivo: cuáles toca un bloqueo y cuáles están «Para resolver». */
export function crearRepositorioDeEstadiasBloqueos(
  db: Kysely<ReservasDb>,
): RepositorioDeEstadiasBloqueos {
  return {
    async abiertasConNochesEn(empresa, habitacionId, desde, hasta) {
      const filas = await db
        .selectFrom("ocupacion_de_agenda as o")
        .innerJoin("estadia as e", (join) =>
          join.onRef("e.id", "=", "o.estadia_id").onRef("e.empresa_id", "=", "o.empresa_id"),
        )
        .select("e.id as id")
        .distinct()
        .where("o.empresa_id", "=", empresa)
        .where("o.recurso_id", "=", habitacionId)
        .where("o.vigente", "=", true)
        .where("e.estado", "in", ["CONFIRMADA", "EN_CASA"])
        .where(sql<boolean>`o.noches && daterange(${desde}::date, ${hasta}::date, '[)')`)
        .orderBy("e.id")
        .execute();
      return filas.map((f) => f.id);
    },
    async presentesEntre(empresa, habitacionId, inicio, fin) {
      const r = await sql<{ id: string }>`
        SELECT e.id
          FROM estadia e
          JOIN recurso h ON h.id = e.recurso_id AND h.empresa_id = e.empresa_id
         WHERE e.empresa_id = ${empresa} AND e.recurso_id = ${habitacionId} AND e.estado IN ('CONFIRMADA', 'EN_CASA')
           AND tstzrange(CASE WHEN e.estado = 'EN_CASA' THEN NULL ELSE timezone(${ZONA_DE_ARGENTINA}, e.entrada + h.hora_entrada) END,
                         timezone(${ZONA_DE_ARGENTINA}, e.salida + h.hora_salida), '[)')
               && tstzrange(${inicio}::timestamptz, ${fin}::timestamptz, '[)')
         ORDER BY e.id
      `.execute(db);
      return r.rows.map((f) => f.id);
    },
    async marcadasPorElBloqueo(empresa, bloqueoId) {
      const filas = await db
        .selectFrom("ocupacion_de_agenda")
        .select("estadia_id")
        .distinct()
        .where("empresa_id", "=", empresa)
        .where("bajo_bloqueo_id", "=", bloqueoId)
        .where("vigente", "=", true)
        .orderBy("estadia_id")
        .execute();
      return filas.flatMap((f) => (f.estadia_id === null ? [] : [f.estadia_id]));
    },
    async paraResolver(empresa, sucursales, hoy): Promise<readonly EstadiaParaResolver[]> {
      if (sucursales !== null && sucursales.length === 0) return [];
      let consulta = db
        .selectFrom("ocupacion_de_agenda as o")
        .innerJoin("estadia as e", (join) =>
          join.onRef("e.id", "=", "o.estadia_id").onRef("e.empresa_id", "=", "o.empresa_id"),
        )
        .innerJoin("recurso as r", (join) =>
          join.onRef("r.id", "=", "o.recurso_id").onRef("r.empresa_id", "=", "o.empresa_id"),
        )
        .select([
          "e.id as estadia_id",
          "e.reserva_id as reserva_id",
          "e.titular as titular",
          "r.nombre as habitacion",
          sql<string>`min(lower(o.noches))::text`.as("desde"),
          sql<string>`max(upper(o.noches))::text`.as("hasta"),
        ])
        .where("o.empresa_id", "=", empresa)
        .where("o.vigente", "=", true)
        .where("o.bajo_bloqueo_id", "is not", null)
        .where("e.estado", "in", ["CONFIRMADA", "EN_CASA"])
        .where(sql<boolean>`upper(o.noches) > ${hoy}::date`);
      if (sucursales !== null) consulta = consulta.where("e.sucursal_id", "in", sucursales);
      const filas = await consulta
        .groupBy(["e.id", "e.reserva_id", "e.titular", "r.id", "r.nombre"])
        .orderBy(sql`min(lower(o.noches))`)
        .orderBy(sql`lower(r.nombre)`)
        .orderBy("e.id")
        .execute();
      return filas.map((f) => ({
        estadiaId: f.estadia_id,
        reservaId: f.reserva_id,
        titular: f.titular,
        habitacion: f.habitacion,
        desde: f.desde,
        hasta: f.hasta,
      }));
    },
  };
}
