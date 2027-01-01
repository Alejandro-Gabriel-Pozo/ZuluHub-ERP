import type { Kysely } from "kysely";
import { esUuidCanonico, type EmpresaId } from "../../../primitivas/identificadores/marca";
import type { SaldosDb } from "./esquema";

/**
 * A QUÉ CARGOS se imputó alguna vez cada uno de esos asientos, también si después se deshizo. Solo los identificadores, en una sola lectura: cuánto cubre hoy cada uno lo dice
 * `historial-de-un-cargo.ts`, el único lugar que netea imputaciones y deshechos.
 */
export interface LecturaDeLosCargosDeUnSaldante {
  cargosDe(
    empresa: EmpresaId,
    saldanteIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly string[]>>;
}

export function crearLecturaDeLosCargosDeUnSaldante(
  db: Kysely<SaldosDb>,
): LecturaDeLosCargosDeUnSaldante {
  return {
    async cargosDe(empresa, saldanteIds) {
      const ids = saldanteIds.filter(esUuidCanonico);
      const porSaldante = new Map<string, string[]>();
      if (ids.length === 0) return porSaldante;
      const filas = await db
        .selectFrom("imputacion_de_saldo")
        .select(["saldante_id", "saldado_id"])
        .distinct()
        .where("empresa_id", "=", empresa)
        .where("saldante_id", "in", ids)
        .orderBy("saldado_id")
        .execute();
      for (const f of filas) {
        const lista = porSaldante.get(f.saldante_id) ?? [];
        lista.push(f.saldado_id);
        porSaldante.set(f.saldante_id, lista);
      }
      return porSaldante;
    },
  };
}
