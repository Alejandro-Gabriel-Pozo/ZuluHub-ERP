import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { FiscalDb } from "./tablas";

/**
 * Solo lectura: ¿la empresa tiene un punto de venta del SISTEMA ACTIVO con ese número, en ese emisor? Lo consulta «Comprobantes de venta cargados» (CVC-2b, DEC-CVC-014) para que un punto
 * cargado a mano no use un número que ya emite el facturador. Filtra por empresa en la consulta y además la base aplica su RLS con el contexto firmado de la transacción: sin ese contexto no
 * devuelve filas. Un error de la base sale como excepción (el llamador rechaza: nunca asume «libre»). Un punto INACTIVO no ocupa el número.
 */
export type LecturaDePuntosActivos = Readonly<{
  existeActivo(empresa: EmpresaId, emisorId: string, numero: number): Promise<boolean>;
}>;

export function crearLecturaDePuntosActivos(db: Kysely<FiscalDb>): LecturaDePuntosActivos {
  return {
    async existeActivo(empresa, emisorId, numero) {
      const fila = await db
        .selectFrom("punto_de_venta")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("emisor_id", "=", emisorId)
        .where("numero", "=", numero)
        .where("estado", "=", "ACTIVO")
        .executeTakeFirst();
      return fila !== undefined;
    },
  };
}
