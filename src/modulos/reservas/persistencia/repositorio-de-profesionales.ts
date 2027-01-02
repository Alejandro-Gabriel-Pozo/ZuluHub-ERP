import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/** El profesional: un recurso por franja y su fila de agenda (0420, alta desde 0425). Las mesas son de otra clase y acá no se ven. */

export type Profesional = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  personaId: string | null;
  /** `AAAA-MM-DD` desde cuando ya no atiende; `null`: atiende. */
  bajaDesde: string | null;
  activoDesde: string;
  version: number;
}>;

export interface RepositorioDeProfesionales {
  porId(empresa: EmpresaId, id: string): Promise<Profesional | null>;
  /** `false` si ya hay un recurso con ese id (no escribe nada). */
  insertar(
    empresa: EmpresaId,
    alta: Omit<Profesional, "bajaDesde" | "version"> &
      Readonly<{ creadoPor: string; dadoDeAltaEn: Date }>,
  ): Promise<boolean>;
  /** ¿Hay en la sucursal otro recurso por franja con ese nombre, sin distinguir mayúsculas? */
  existeElNombre(empresa: EmpresaId, sucursalId: string, nombre: string): Promise<boolean>;
  /** Nombre y baja (del recurso). `false` si la versión ya no es esa. */
  cambiar(
    empresa: EmpresaId,
    id: string,
    version: number,
    datos: Readonly<{ nombre: string; bajaDesde: string | null }>,
  ): Promise<boolean>;
  /** Cuántos turnos reservados le quedan por delante: la baja no los cancela, se avisa. */
  turnosPendientes(empresa: EmpresaId, id: string, ahora: Date): Promise<number>;
  vincularUsuario(empresa: EmpresaId, id: string, personaId: string | null): Promise<void>;
}

export function crearRepositorioDeProfesionales(
  db: Kysely<ReservasDb>,
): RepositorioDeProfesionales {
  return {
    async porId(empresa, id) {
      const f = await db
        .selectFrom("recurso_de_agenda as a")
        .innerJoin("recurso as r", (join) =>
          join.onRef("r.id", "=", "a.recurso_id").onRef("r.empresa_id", "=", "a.empresa_id"),
        )
        .select([
          "r.id",
          "r.sucursal_id",
          "r.nombre",
          "a.persona_id",
          "r.version",
          sql<string>`r.activo_desde::text`.as("activo_desde"),
          sql<string | null>`r.inactivo_desde::text`.as("baja_desde"),
        ])
        .where("a.empresa_id", "=", empresa)
        .where("a.recurso_id", "=", id)
        .where("a.clase", "=", "PROFESIONAL")
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            id: f.id,
            sucursalId: f.sucursal_id,
            nombre: f.nombre,
            personaId: f.persona_id,
            bajaDesde: f.baja_desde,
            activoDesde: f.activo_desde,
            version: f.version,
          };
    },
    async insertar(empresa, a) {
      const escrito = await db
        .insertInto("recurso")
        .values({
          id: a.id,
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          modelo: "FRANJA",
          nombre: a.nombre,
          activo_desde: a.activoDesde,
          creado_por: a.creadoPor,
          dado_de_alta_en: a.dadoDeAltaEn,
        })
        // Sin decir cuál: la perdedora de dos altas a la vez puede chocar primero con cualquiera de los índices únicos.
        .onConflict((oc) => oc.doNothing())
        .returning("id")
        .executeTakeFirst();
      if (escrito === undefined) return false;
      await db
        .insertInto("recurso_de_agenda")
        .values({
          recurso_id: a.id,
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          clase: "PROFESIONAL",
          persona_id: a.personaId,
          creado_por: a.creadoPor,
          dado_de_alta_en: a.dadoDeAltaEn,
        })
        .execute();
      return true;
    },
    async existeElNombre(empresa, sucursalId, nombre) {
      const r = await sql`
        SELECT 1 FROM recurso
         WHERE empresa_id = ${empresa} AND sucursal_id = ${sucursalId} AND modelo = 'FRANJA'
           AND nombre COLLATE sucursal_nombre_ci = ${nombre}
      `.execute(db);
      return r.rows.length > 0;
    },
    async cambiar(empresa, id, version, datos) {
      const f = await db
        .updateTable("recurso")
        .set({ nombre: datos.nombre, inactivo_desde: datos.bajaDesde })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("modelo", "=", "FRANJA")
        .where("version", "=", version)
        .returning("id")
        .executeTakeFirst();
      return f !== undefined;
    },
    async turnosPendientes(empresa, id, ahora) {
      const f = await db
        .selectFrom("turno")
        .select((eb) => eb.fn.countAll<string>().as("n"))
        .where("empresa_id", "=", empresa)
        .where("recurso_id", "=", id)
        .where("estado", "=", "RESERVADO")
        .where("fin", ">", ahora)
        .executeTakeFirstOrThrow();
      return Number(f.n);
    },
    async vincularUsuario(empresa, id, personaId) {
      await db
        .updateTable("recurso_de_agenda")
        .set({ persona_id: personaId })
        .where("empresa_id", "=", empresa)
        .where("recurso_id", "=", id)
        .execute();
    },
  };
}
