import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/**
 * Si el proveedor tiene alguna diferencia de la conciliación sin cerrar: `ABIERTA` (nadie la resolvió) o `ESPERANDO_DOCUMENTO` (se pidió el documento y todavía no lo cubre). Una pregunta de sí o no, sin
 * datos de la diferencia. La usa la composición para decidir si se puede anonimizar al proveedor (DEC-CLI-001, fuente 7). La diferencia no guarda al proveedor: es el de la factura de origen
 * (`comprobante_id`). Solo lectura; filtra por la empresa; un texto que no es un UUID no es el id de ningún proveedor.
 */
export interface LecturaDeDiferenciasDelProveedor {
  hayDiferenciaSinCerrar(empresa: EmpresaId, proveedorId: string): Promise<boolean>;
}

/** Los estados de una diferencia que todavía piden algo: sin resolver, o esperando el documento que la cubre. */
const ESTADOS_SIN_CERRAR = ["ABIERTA", "ESPERANDO_DOCUMENTO"] as const;

export function crearLecturaDeDiferenciasDelProveedor(
  db: Kysely<ComprasDb>,
): LecturaDeDiferenciasDelProveedor {
  return {
    async hayDiferenciaSinCerrar(empresa, proveedorId) {
      if (!esUuid(proveedorId)) return false;
      const fila = await db
        .selectFrom("diferencia_de_compra as d")
        .innerJoin("comprobante_de_proveedor as c", (j) =>
          j.onRef("c.id", "=", "d.comprobante_id").onRef("c.empresa_id", "=", "d.empresa_id"),
        )
        .select("d.id")
        .where("d.empresa_id", "=", empresa)
        .where("c.proveedor_id", "=", proveedorId)
        .where("d.estado", "in", ESTADOS_SIN_CERRAR)
        .limit(1)
        .executeTakeFirst();
      return fila !== undefined;
    },
  };
}
