import { sql, type Kysely } from "kysely";
import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { StockDb } from "./esquema";
import { esUuid } from "./filas";

/**
 * Los insumos que se vendieron SIN cobertura (DEC-STK-026): cada insumo de una opción que no tenía artículo activo ni receta vigente deja una auditoría `CONSUMO_SIN_COBERTURA` (entidad
 * `ejemplar_de_ticket`, id del ejemplar) escrita por `registrarSalidaPorVenta` en la MISMA transacción del cierre. Esta lectura no escribe nada ni guarda una copia: busca esas auditorías por
 * `(empresa_id, entidad_id)`, que cubre el índice parcial de la migración 0201, y trae el nombre del insumo. El alcance se aplica por la sucursal que la auditoría registró; sin sucursales en el
 * alcance, nada. Un id mal formado devuelve vacío (no lanza).
 */

export type InsumoSinCoberturaLeido = Readonly<{
  insumoId: string;
  /** `null` si el producto ya no figura (no debería pasar: la base lo referencia). */
  nombre: string | null;
}>;

export interface LecturasDeCoberturaDeConsumo {
  /** Los insumos sin cobertura de la venta de ese ejemplar, sin repetir, en el orden en que se registraron. */
  deUnEjemplar(
    empresa: EmpresaId,
    filtro: Readonly<{ alcance: AlcanceDeSucursales; ejemplarId: string }>,
  ): Promise<InsumoSinCoberturaLeido[]>;
}

export function crearLecturasDeCoberturaDeConsumo(
  db: Kysely<StockDb>,
): LecturasDeCoberturaDeConsumo {
  return {
    async deUnEjemplar(empresa, filtro) {
      if (!esUuid(filtro.ejemplarId)) return [];
      if (filtro.alcance !== "TODAS" && filtro.alcance.length === 0) return [];
      const { rows } = await sql<{ insumo_id: string; nombre: string | null }>`
        select distinct on (a.despues ->> 'insumoId') a.despues ->> 'insumoId' as insumo_id, p.nombre as nombre
          from auditoria_empresa a
          left join producto p
            on p.empresa_id = a.empresa_id and p.id = (a.despues ->> 'insumoId')::uuid
         where a.empresa_id = ${empresa} and a.accion = 'CONSUMO_SIN_COBERTURA'
           and a.entidad = 'ejemplar_de_ticket' and a.entidad_id = ${filtro.ejemplarId}
           ${
             filtro.alcance === "TODAS"
               ? sql``
               : sql`and a.despues ->> 'sucursalId' in (${sql.join([...filtro.alcance])})`
           }
         order by a.despues ->> 'insumoId', a.id`.execute(db);
      return rows.map((r) => ({ insumoId: r.insumo_id, nombre: r.nombre }));
    },
  };
}
