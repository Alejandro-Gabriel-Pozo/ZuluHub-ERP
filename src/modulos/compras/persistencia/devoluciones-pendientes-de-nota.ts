import { sql, type Kysely } from "kysely";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/** «Pendiente de nota»: marcada, confirmada y sin una nota VIGENTE que la cubra (si la nota se anula, vuelve a estar pendiente). */
export const PENDIENTE_DE_NOTA = sql<boolean>`(d.nota_pendiente and d.estado = 'CONFIRMADA' and not exists (
  select 1 from devolucion_cubierta_por_nota c
    join comprobante_de_proveedor n on n.id = c.nota_id and n.empresa_id = c.empresa_id
   where c.empresa_id = d.empresa_id and c.devolucion_id = d.id and n.estado = 'REGISTRADO'))`;

/** Los dos métodos del repositorio de devoluciones que viven de la nota de crédito. */
export interface RepositorioDeLaNotaPendiente {
  /** La nota cubre la devolución. Repetir el mismo par no escribe dos veces; otra nota vigente sobre la misma devolución la rechaza la base. */
  cubrirConNota(
    empresa: EmpresaId,
    vinculo: Readonly<{ devolucionId: string; notaId: string; registradoPor: string }>,
  ): Promise<void>;
  /** ¿Una nota VIGENTE la cubre? (si la nota se anula, deja de cubrirla). */
  cubiertaPorNotaVigente(empresa: EmpresaId, devolucionId: string): Promise<boolean>;
  /** La factura de la nota vigente que la cubre, para llevar hasta la nota que hay que anular; `null` si no la cubre ninguna. */
  facturaDeLaNotaQueCubre(empresa: EmpresaId, devolucionId: string): Promise<string | null>;
  /** Las pendientes de nota de un proveedor, de la más vieja a la más nueva, dentro de las sucursales dadas (hasta `limite`). */
  pendientesDeNota(
    empresa: EmpresaId,
    filtro: Readonly<{
      proveedorId: string;
      sucursales: "TODAS" | readonly string[];
      limite: number;
    }>,
  ): Promise<readonly Readonly<{ id: string; numero: number; fechaNegocio: string }>[]>;
}

/** La parte del repositorio de devoluciones que vive de la nota de crédito (0221). */
export function metodosDeLaNotaPendiente(db: Kysely<ComprasDb>): RepositorioDeLaNotaPendiente {
  return {
    async cubrirConNota(empresa, vinculo) {
      await db
        .insertInto("devolucion_cubierta_por_nota")
        .values({
          empresa_id: empresa,
          devolucion_id: vinculo.devolucionId,
          nota_id: vinculo.notaId,
          registrado_por: vinculo.registradoPor,
        })
        .onConflict((oc) => oc.columns(["empresa_id", "devolucion_id", "nota_id"]).doNothing())
        .execute();
    },
    async cubiertaPorNotaVigente(empresa, devolucionId) {
      const fila = await db
        .selectFrom("devolucion_cubierta_por_nota as c")
        .innerJoin("comprobante_de_proveedor as n", (j) =>
          j.onRef("n.id", "=", "c.nota_id").onRef("n.empresa_id", "=", "c.empresa_id"),
        )
        .select("c.devolucion_id")
        .where("c.empresa_id", "=", empresa)
        .where("c.devolucion_id", "=", devolucionId)
        .where("n.estado", "=", "REGISTRADO")
        .limit(1)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async facturaDeLaNotaQueCubre(empresa, devolucionId) {
      const fila = await db
        .selectFrom("devolucion_cubierta_por_nota as c")
        .innerJoin("comprobante_de_proveedor as n", (j) =>
          j.onRef("n.id", "=", "c.nota_id").onRef("n.empresa_id", "=", "c.empresa_id"),
        )
        .select("n.comprobante_asociado_id as factura_id")
        .where("c.empresa_id", "=", empresa)
        .where("c.devolucion_id", "=", devolucionId)
        .where("n.estado", "=", "REGISTRADO")
        .limit(1)
        .executeTakeFirst();
      return fila?.factura_id ?? null;
    },
    async pendientesDeNota(empresa, filtro) {
      if (!esUuid(filtro.proveedorId)) return [];
      if (filtro.sucursales !== "TODAS" && filtro.sucursales.length === 0) return [];
      let consulta = db
        .selectFrom("devolucion_a_proveedor as d")
        .select([
          "d.id as id",
          "d.numero as numero",
          sql<string>`d.fecha_negocio::text`.as("fecha_negocio"),
        ])
        .where("d.empresa_id", "=", empresa)
        .where("d.proveedor_id", "=", filtro.proveedorId)
        .where(PENDIENTE_DE_NOTA);
      if (filtro.sucursales !== "TODAS") {
        consulta = consulta.where("d.sucursal_id", "in", [...filtro.sucursales]);
      }
      const filas = await consulta.orderBy("d.numero").limit(filtro.limite).execute();
      return filas.map((f) => ({ id: f.id, numero: f.numero, fechaNegocio: f.fecha_negocio }));
    },
  };
}
