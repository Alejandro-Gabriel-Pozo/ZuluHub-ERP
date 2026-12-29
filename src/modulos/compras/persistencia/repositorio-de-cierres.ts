import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/** El orden de los pedidos (con el alias `p`): primero los abiertos y, entre iguales, el último. Con uno abierto y otros cerrados (0283), el vigente es el abierto. */
export const ABIERTOS_PRIMERO = sql`exists (select 1 from cierre_de_pedido c where c.empresa_id = p.empresa_id and c.pedido_id = p.id), p.registrado_en desc`;

export type CierreGuardado = Readonly<{ pedidoId: string; cerradoPor: string; cerradoEn: Date }>;

/**
 * El cierre de un pedido de pago (0207): de solo inserción, una vez por pedido. Todo filtra por empresa. Cerrar el mismo pedido dos veces (también a la vez) NO duplica ni falla: `INSERT … ON CONFLICT DO NOTHING` y `cerrar` devuelve `creado: false` al que llega segundo.
 * La base exige que el pedido sea un original de la empresa y que `cerrado_por` sea la persona del contexto.
 */
export interface RepositorioDeCierres {
  cerrar(empresa: EmpresaId, pedidoId: string, por: string): Promise<Readonly<{ creado: boolean }>>;
  /** El cierre del pedido, o `null` si sigue abierto. */
  de(empresa: EmpresaId, pedidoId: string): Promise<CierreGuardado | null>;
}

export function crearRepositorioDeCierres(db: Kysely<ComprasDb>): RepositorioDeCierres {
  return {
    async cerrar(empresa, pedidoId, por) {
      const filas = await db
        .insertInto("cierre_de_pedido")
        .values({ empresa_id: empresa, pedido_id: pedidoId, cerrado_por: por })
        .onConflict((c) => c.columns(["empresa_id", "pedido_id"]).doNothing())
        .returning("id")
        .execute();
      return { creado: filas.length === 1 };
    },
    async de(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return null;
      const fila = await db
        .selectFrom("cierre_de_pedido")
        .select(["pedido_id", "cerrado_por", "cerrado_en"])
        .where("empresa_id", "=", empresa)
        .where("pedido_id", "=", pedidoId)
        .executeTakeFirst();
      return fila === undefined
        ? null
        : { pedidoId: fila.pedido_id, cerradoPor: fila.cerrado_por, cerradoEn: fila.cerrado_en };
    },
  };
}
