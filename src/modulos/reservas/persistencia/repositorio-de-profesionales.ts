import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/** El profesional: un recurso por franja y su fila de agenda (0420, alta desde 0425). Las mesas son de otra clase y acá no se ven. */

export type Profesional = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  personaId: string | null;
}>;

export interface RepositorioDeProfesionales {
  porId(empresa: EmpresaId, id: string): Promise<Profesional | null>;
  /** `false` si ya hay un recurso con ese id (no escribe nada). */
  insertar(
    empresa: EmpresaId,
    alta: Profesional & Readonly<{ activoDesde: string; creadoPor: string; dadoDeAltaEn: Date }>,
  ): Promise<boolean>;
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
        .select(["r.id", "r.sucursal_id", "r.nombre", "a.persona_id"])
        .where("a.empresa_id", "=", empresa)
        .where("a.recurso_id", "=", id)
        .where("a.clase", "=", "PROFESIONAL")
        .executeTakeFirst();
      return f === undefined
        ? null
        : { id: f.id, sucursalId: f.sucursal_id, nombre: f.nombre, personaId: f.persona_id };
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
        .onConflict((oc) => oc.column("id").doNothing())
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
