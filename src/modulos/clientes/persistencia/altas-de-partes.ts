import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ClientesDb } from "./esquema";

export interface AltasDePartes {
  /** Cuándo se dio de alta cada una (solo las que son de la empresa). */
  altasDe(empresa: EmpresaId, partes: readonly string[]): Promise<ReadonlyMap<string, Date>>;
}

export function crearAltasDePartes(db: Kysely<ClientesDb>): AltasDePartes {
  return {
    async altasDe(empresa, ids) {
      if (ids.length === 0) return new Map();
      const filas = await db
        .selectFrom("parte")
        .select(["id", "creado_en"])
        .where("empresa_id", "=", empresa)
        .where("id", "in", [...ids])
        .execute();
      return new Map(filas.map((f) => [f.id, f.creado_en]));
    },
  };
}
