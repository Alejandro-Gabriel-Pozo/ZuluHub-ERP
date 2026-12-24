import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/** Lo que las devoluciones le dicen a las compras de las que salieron: qué frena anularlas, cuánto se devolvió y el bloqueo compartido. */
export interface RepositorioDeLosVinculosConCompras {
  /** Los números de las devoluciones CONFIRMADAS con alguna línea vinculada a esa compra, de menor a mayor y sin repetir (lo que frena anularla). */
  vigentesDeLaCompra(empresa: EmpresaId, recepcionId: string): Promise<readonly number[]>;
  /** Lo devuelto y vigente (devoluciones CONFIRMADAS) de una línea de una compra, en texto exacto (`0` si nada): lo recibido no puede bajar de acá. */
  devueltoVigenteDeLaLinea(empresa: EmpresaId, recepcionId: string, linea: number): Promise<string>;
  /**
   * Toma `FOR SHARE` las compras de origen de una devolución, de a una y por id: una anulación de la misma compra (`FOR UPDATE`) espera a esta devolución y una devolución espera a esa
   * anulación. Se toman ANTES de la salida de stock para respetar el orden de bloqueos de anular (compra, después stock) y no dar abrazo mortal.
   */
  compartirCompras(empresa: EmpresaId, recepcionIds: readonly string[]): Promise<void>;
}

export function metodosDeLosVinculosConCompras(
  db: Kysely<ComprasDb>,
): RepositorioDeLosVinculosConCompras {
  return {
    async vigentesDeLaCompra(empresa, recepcionId) {
      if (!esUuid(recepcionId)) return [];
      const filas = await db
        .selectFrom("linea_de_devolucion as l")
        .innerJoin("devolucion_a_proveedor as d", (j) =>
          j.onRef("d.id", "=", "l.devolucion_id").onRef("d.empresa_id", "=", "l.empresa_id"),
        )
        .select("d.numero as numero")
        .distinct()
        .where("l.empresa_id", "=", empresa)
        .where("l.recepcion_id", "=", recepcionId)
        .where("d.estado", "=", "CONFIRMADA")
        .orderBy("d.numero")
        .execute();
      return filas.map((f) => f.numero);
    },
    async devueltoVigenteDeLaLinea(empresa, recepcionId, linea) {
      if (!esUuid(recepcionId)) return "0";
      const fila = await db
        .selectFrom("linea_de_devolucion as l")
        .innerJoin("devolucion_a_proveedor as d", (j) =>
          j.onRef("d.id", "=", "l.devolucion_id").onRef("d.empresa_id", "=", "l.empresa_id"),
        )
        .select(sql<string>`coalesce(sum(l.cantidad), 0)::text`.as("devuelto"))
        .where("l.empresa_id", "=", empresa)
        .where("l.recepcion_id", "=", recepcionId)
        .where("l.linea_de_recepcion", "=", linea)
        .where("d.estado", "=", "CONFIRMADA")
        .executeTakeFirstOrThrow();
      return fila.devuelto;
    },
    async compartirCompras(empresa, recepcionIds) {
      const ids = [...new Set(recepcionIds)].filter(esUuid).sort();
      for (const id of ids) {
        await db
          .selectFrom("recepcion")
          .select("id")
          .where("empresa_id", "=", empresa)
          .where("id", "=", id)
          .forShare()
          .executeTakeFirst();
      }
    },
  };
}
