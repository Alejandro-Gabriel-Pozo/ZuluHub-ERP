import { sql, type Kysely } from "kysely";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { StockDb } from "./esquema";

/**
 * Lo que mira la carga a mano ANTES de escribir, para avisar (nunca para frenar): si ya se contó después del día que se carga (DEC-STK-042) y si hay una entrada parecida reciente (DEC-STK-036).
 * Solo `select`, sin bloqueos: es un aviso, y una carga simultánea de otra persona puede no verse todavía.
 */
export interface LecturasDeCargaAMano {
  /** La hora de conteo más nueva de ese artículo en ese depósito entre los conteos APLICADOS, o `null`. */
  ultimoConteoAplicado(
    empresa: EmpresaId,
    depositoId: string,
    articuloId: string,
  ): Promise<Date | null>;
  /** El renglón que más recientemente sumó existencia de ese artículo en la sucursal (entrada, o anulación que devolvió) desde `desde`, sin contar lo anulado; o `null`. */
  entradaReciente(
    empresa: EmpresaId,
    sucursal: SucursalId,
    articuloId: string,
    desde: Date,
  ): Promise<Readonly<{ cantidad: string; hechoEn: Date }> | null>;
}

export function crearLecturasDeCargaAMano(db: Kysely<StockDb>): LecturasDeCargaAMano {
  return {
    async ultimoConteoAplicado(empresa, depositoId, articuloId) {
      const { rows } = await sql<{ contado_en: Date | null }>`
        select max(d.contado_en) as contado_en
          from conteo_diferencia d
          join conteo_fisico c on c.id = d.conteo_id and c.empresa_id = d.empresa_id
         where d.empresa_id = ${empresa} and d.articulo_id = ${articuloId}::uuid
           and c.deposito_id = ${depositoId}::uuid and c.estado = 'APLICADO'
      `.execute(db);
      return rows[0]?.contado_en ?? null;
    },
    async entradaReciente(empresa, sucursal, articuloId, desde) {
      const { rows } = await sql<{ cantidad: string; hecho_en: Date }>`
        select r.cantidad::text as cantidad, r.hecho_en
          from renglon_de_movimiento r
          join movimiento_de_stock m on m.id = r.movimiento_id and m.empresa_id = r.empresa_id
          join deposito d on d.id = r.deposito_id and d.empresa_id = r.empresa_id
         where r.empresa_id = ${empresa} and r.articulo_id = ${articuloId}::uuid and d.sucursal_id = ${sucursal}::uuid
           and r.cantidad > 0 and m.clase in ('ENTRADA', 'ANULACION') and m.registrado_en >= ${desde}::timestamptz
           and not exists (select 1 from movimiento_de_stock x where x.empresa_id = m.empresa_id and x.anula_a = m.id)
         order by m.registrado_en desc, m.id desc
         limit 1
      `.execute(db);
      const fila = rows[0];
      return fila === undefined ? null : { cantidad: fila.cantidad, hechoEn: fila.hecho_en };
    },
  };
}
