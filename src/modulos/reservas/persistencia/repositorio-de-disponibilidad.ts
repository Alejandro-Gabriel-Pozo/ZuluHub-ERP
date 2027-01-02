import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

export type TipoParaLaDisponibilidad = Readonly<{
  id: string;
  nombre: string;
  activa: boolean;
}>;

export type HabitacionConSusTipos = Readonly<{
  id: string;
  nombre: string;
  activoDesde: string;
  inactivoDesde: string | null;
  tipos: readonly Readonly<{ tipoId: string; vigenteDesde: string }>[];
}>;

export type OcupacionDeLaAgenda = Readonly<{
  habitacionId: string;
  desde: string;
  hasta: string;
  /** `null` si la ocupación no es de un bloqueo. */
  bloqueoId: string | null;
}>;

/**
 * La lectura de la disponibilidad: lo que hace falta para decir qué habitaciones de UNA sucursal hay libres cada noche de `[desde, hasta)`. Solo lee (sin tabla propia): los tipos, las
 * habitaciones que se ofrecen alguna noche del rango con todas sus asignaciones de tipo, y las ocupaciones vigentes de la agenda que pisan el rango. Todo filtra por empresa y sucursal; el
 * caso de uso lo corre en UNA transacción para que las tres lecturas vean la misma foto.
 */
export interface RepositorioDeDisponibilidad {
  tipos(empresa: EmpresaId, sucursalId: string): Promise<readonly TipoParaLaDisponibilidad[]>;
  habitaciones(
    empresa: EmpresaId,
    sucursalId: string,
    desde: string,
    hasta: string,
  ): Promise<readonly HabitacionConSusTipos[]>;
  ocupaciones(
    empresa: EmpresaId,
    sucursalId: string,
    desde: string,
    hasta: string,
    /** El instante del pedido: una retención vencida a esta hora ya no ocupa, aunque nadie la haya liberado. */
    ahora: Date,
  ): Promise<readonly OcupacionDeLaAgenda[]>;
}

export function crearRepositorioDeDisponibilidad(
  db: Kysely<ReservasDb>,
): RepositorioDeDisponibilidad {
  return {
    async tipos(empresa, sucursalId) {
      const filas = await db
        .selectFrom("categoria_de_recurso")
        .select(["id", "nombre", "activa"])
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursalId)
        .orderBy(sql`lower(nombre)`)
        .orderBy("id")
        .execute();
      return filas.map((f) => ({ id: f.id, nombre: f.nombre, activa: f.activa }));
    },
    async habitaciones(empresa, sucursalId, desde, hasta) {
      const filas = await db
        .selectFrom("recurso")
        .select([
          "id",
          "nombre",
          sql<string>`activo_desde::text`.as("activo_desde"),
          sql<string | null>`inactivo_desde::text`.as("inactivo_desde"),
        ])
        .where("empresa_id", "=", empresa)
        .where("modelo", "=", "NOCHE")
        .where("sucursal_id", "=", sucursalId)
        .where("activo_desde", "<", sql<string>`${hasta}::date`)
        .where((eb) =>
          eb.or([
            eb("inactivo_desde", "is", null),
            eb("inactivo_desde", ">", sql<string>`${desde}::date`),
          ]),
        )
        .orderBy(sql`lower(nombre)`)
        .orderBy("id")
        .execute();
      if (filas.length === 0) return [];
      const asignaciones = await db
        .selectFrom("categoria_del_recurso")
        .select([
          "recurso_id",
          "categoria_id",
          sql<string>`vigente_desde::text`.as("vigente_desde"),
        ])
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursalId)
        .where(
          "recurso_id",
          "in",
          filas.map((f) => f.id),
        )
        .where("vigente_desde", "<", sql<string>`${hasta}::date`)
        .orderBy("recurso_id")
        .orderBy("vigente_desde")
        .execute();
      return filas.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        activoDesde: f.activo_desde,
        inactivoDesde: f.inactivo_desde,
        tipos: asignaciones
          .filter((a) => a.recurso_id === f.id)
          .map((a) => ({ tipoId: a.categoria_id, vigenteDesde: a.vigente_desde })),
      }));
    },
    async ocupaciones(empresa, sucursalId, desde, hasta, ahora) {
      const filas = await db
        .selectFrom("ocupacion_de_agenda")
        .select([
          "recurso_id",
          sql<string>`lower(noches)::text`.as("desde"),
          sql<string>`upper(noches)::text`.as("hasta"),
          "bloqueo_id",
        ])
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursalId)
        .where("vigente", "=", true)
        .where((eb) => eb.or([eb("vence_en", "is", null), eb("vence_en", ">", ahora)]))
        .where(sql<boolean>`noches && daterange(${desde}::date, ${hasta}::date, '[)')`)
        .orderBy("recurso_id")
        .orderBy(sql`lower(noches)`)
        .execute();
      return filas.map((f) => ({
        habitacionId: f.recurso_id,
        desde: f.desde,
        hasta: f.hasta,
        bloqueoId: f.bloqueo_id,
      }));
    },
  };
}
