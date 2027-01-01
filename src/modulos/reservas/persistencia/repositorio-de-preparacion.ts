import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

export type EstadoDePreparacion = "SUCIA" | "EN_LIMPIEZA" | "LISTA";

/** El último evento guardado de una habitación (0470). */
export type EventoDePreparacion = Readonly<{
  numero: number;
  estado: EstadoDePreparacion;
  armadoId: string | null;
}>;

export type AltaDeEventoDePreparacion = Readonly<{
  sucursalId: string;
  habitacionId: string;
  numero: number;
  estadoAnterior: EstadoDePreparacion | null;
  estado: EstadoDePreparacion;
  /** `BLOQUEO` materializa lo que se derivó de un bloqueo terminado; `MANUAL` es lo que marca una persona. */
  origen: "MANUAL" | "BLOQUEO";
  armadoId: string | null;
  claveIdempotencia: string | null;
  huella: string | null;
  hechoPor: string;
  hechoEn: Date;
}>;

/**
 * La limpieza de las habitaciones: historia de solo alta. La regla de «cómo está» vive en la base (`estado_de_preparacion`, la misma que usa el candado de la entrada): acá no se repite.
 */
export interface RepositorioDePreparacion {
  encendida(empresa: EmpresaId): Promise<boolean>;
  ultimo(empresa: EmpresaId, habitacionId: string): Promise<EventoDePreparacion | null>;
  /** Cómo está a esa hora (cuenta el bloqueo que terminó después del último evento). */
  estado(empresa: EmpresaId, habitacionId: string, ahora: Date): Promise<EstadoDePreparacion>;
  porClave(
    empresa: EmpresaId,
    clave: string,
  ): Promise<Readonly<{ habitacionId: string; huella: string }> | null>;
  insertar(empresa: EmpresaId, alta: AltaDeEventoDePreparacion): Promise<void>;
}

export function crearRepositorioDePreparacion(db: Kysely<ReservasDb>): RepositorioDePreparacion {
  return {
    async encendida(empresa) {
      const r = await sql<{ si: boolean }>`SELECT limpieza_encendida(${empresa}) AS si`.execute(db);
      return r.rows[0]?.si === true;
    },
    async ultimo(empresa, habitacionId) {
      const f = await db
        .selectFrom("evento_de_preparacion")
        .select(["numero", "estado", "armado_id"])
        .where("empresa_id", "=", empresa)
        .where("recurso_id", "=", habitacionId)
        .orderBy("numero", "desc")
        .limit(1)
        .executeTakeFirst();
      return f === undefined
        ? null
        : { numero: f.numero, estado: f.estado as EstadoDePreparacion, armadoId: f.armado_id };
    },
    async estado(empresa, habitacionId, ahora) {
      const r = await sql<{ estado: EstadoDePreparacion }>`
        SELECT estado_de_preparacion(${empresa}, ${habitacionId}, ${ahora}) AS estado
      `.execute(db);
      const fila = r.rows[0];
      if (fila === undefined) throw new Error("invariante rota: la habitación sin estado");
      return fila.estado;
    },
    async porClave(empresa, clave) {
      const f = await db
        .selectFrom("evento_de_preparacion")
        .select(["recurso_id", "huella"])
        .where("empresa_id", "=", empresa)
        .where("clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return f === undefined || f.huella === null
        ? null
        : { habitacionId: f.recurso_id, huella: f.huella };
    },
    async insertar(empresa, a) {
      await db
        .insertInto("evento_de_preparacion")
        .values({
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          recurso_id: a.habitacionId,
          numero: a.numero,
          estado_anterior: a.estadoAnterior,
          estado: a.estado,
          origen: a.origen,
          armado_id: a.armadoId,
          clave_idempotencia: a.claveIdempotencia,
          huella: a.huella,
          hecho_por: a.hechoPor,
          hecho_en: a.hechoEn,
        })
        .execute();
    },
  };
}
