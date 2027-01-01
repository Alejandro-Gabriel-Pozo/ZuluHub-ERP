import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { esUuid } from "../dominio/identificadores";
import type { CajaDb } from "./esquema";

/** De una lista de orígenes devolubles, cuáles tienen alguna devolución vigente (su egreso sin anulación espejo): una sola consulta. Solo lectura, con la empresa en el filtro. */
export interface LecturaDeDevolucionesPorOrigen {
  conDevolucionVigente(
    empresa: EmpresaId,
    tipo: string,
    ids: readonly string[],
  ): Promise<ReadonlySet<string>>;
}

export function crearLecturaDeDevolucionesPorOrigen(
  db: Kysely<CajaDb>,
): LecturaDeDevolucionesPorOrigen {
  return {
    async conDevolucionVigente(empresa, tipo, ids) {
      const validos = ids.filter(esUuid);
      if (validos.length === 0) return new Set();
      const filas = await db
        .selectFrom("movimiento_de_dinero as d")
        .select("d.devuelve_origen_id as origen_id")
        .distinct()
        .where("d.empresa_id", "=", empresa)
        .where("d.devuelve_origen_tipo", "=", tipo as "ventas.cobranza_de_ticket")
        .where("d.devuelve_origen_id", "in", validos)
        .where("d.devolucion_id", "is not", null)
        // Vigente: la misma regla que `devueltoDeOrigen`.
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("movimiento_caja as a")
                .select("a.id")
                .whereRef("a.empresa_id", "=", "d.empresa_id")
                .whereRef("a.anula_a", "=", "d.movimiento_id")
                .where("a.clase", "=", "ANULACION"),
            ),
          ),
        )
        .execute();
      return new Set(filas.flatMap((f) => (f.origen_id === null ? [] : [f.origen_id])));
    },
  };
}
