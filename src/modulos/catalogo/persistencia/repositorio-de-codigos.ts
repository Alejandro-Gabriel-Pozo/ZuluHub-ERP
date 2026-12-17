import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { CatalogoDb } from "./esquema";
import { FORMA_DE_UUID } from "./filas";

/**
 * Lo que la asignación masiva de códigos de producto necesita de la base (17/12/2026), aparte de `RepositorioDeProductos` para no agrandarlo. Todo va por empresa.
 */
export interface RepositorioDeCodigos {
  /**
   * Toma el turno de la empresa para asignar códigos (`pg_advisory_xact_lock`, se suelta sola al terminar la transacción): los lotes de una misma empresa se turnan, así dos lotes que piden «A1» y «a1» no
   * pasan los dos el chequeo de repetidos (el índice único de la base distingue mayúsculas). Se llama ANTES de leer los códigos en uso. La edición a mano de un solo producto NO toma este turno (riesgo menor declarado).
   */
  tomarElTurno(empresa: EmpresaId): Promise<void>;
  /** Todos los códigos internos que ya usa la empresa (cualquier producto, activo o no), para decidir repetidos. */
  enUso(
    empresa: EmpresaId,
  ): Promise<ReadonlyArray<Readonly<{ productoId: string; codigo: string }>>>;
  /**
   * Fija el código SOLO si el producto todavía no tiene (`UPDATE … WHERE codigo IS NULL`): nunca pisa uno ya cargado. `true` si lo escribió. El disparador del producto sube su versión; la
   * restricción única de la base es la última defensa contra un repetido exacto.
   */
  asignar(empresa: EmpresaId, productoId: string, codigo: string): Promise<boolean>;
}

export function crearRepositorioDeCodigos(db: Kysely<CatalogoDb>): RepositorioDeCodigos {
  return {
    async tomarElTurno(empresa) {
      await sql`select pg_advisory_xact_lock(hashtextextended(${`codigos-de-producto:${empresa}`}, 0))`.execute(
        db,
      );
    },
    async enUso(empresa) {
      const filas = await db
        .selectFrom("producto")
        .select(["id", "codigo"])
        .where("empresa_id", "=", empresa)
        .where("codigo", "is not", null)
        .execute();
      return filas.map((f) => ({ productoId: f.id, codigo: f.codigo as string }));
    },
    async asignar(empresa, productoId, codigo) {
      if (!FORMA_DE_UUID.test(productoId)) return false;
      const fila = await db
        .updateTable("producto")
        .set({ codigo })
        .where("empresa_id", "=", empresa)
        .where("id", "=", productoId)
        .where("codigo", "is", null)
        .returning("id")
        .executeTakeFirst();
      return fila !== undefined;
    },
  };
}
