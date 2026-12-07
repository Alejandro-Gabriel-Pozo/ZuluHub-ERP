import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { EstadoDeOrden } from "../dominio/orden-de-compra";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/**
 * Si el proveedor tiene alguna orden de compra en ese estado: una pregunta de sí o no, sin datos de la orden. La usa la composición para decidir si se puede anonimizar al proveedor
 * (DEC-CLI-001, 06/12/2026): una orden PEDIDA o en BORRADOR es una operación sin resolver. Solo lectura; filtra por la empresa; un texto que no es un UUID no es el id de ningún proveedor.
 */
export interface LecturaDeOrdenesPorEstado {
  hayOrdenEnEstado(
    empresa: EmpresaId,
    proveedorId: string,
    estado: EstadoDeOrden,
  ): Promise<boolean>;
}

export function crearLecturaDeOrdenesPorEstado(db: Kysely<ComprasDb>): LecturaDeOrdenesPorEstado {
  return {
    async hayOrdenEnEstado(empresa, proveedorId, estado) {
      if (!esUuid(proveedorId)) return false;
      const fila = await db
        .selectFrom("orden_de_compra")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("proveedor_id", "=", proveedorId)
        .where("estado", "=", estado)
        .limit(1)
        .executeTakeFirst();
      return fila !== undefined;
    },
  };
}
