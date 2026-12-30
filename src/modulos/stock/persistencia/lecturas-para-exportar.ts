import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { ClaseDeMovimiento } from "../dominio/movimiento";
import type { StockDb } from "./esquema";
import { claseDeMovimientoGuardada } from "./modelo";

/**
 * Lo que lee la exportación de movimientos de stock a Excel: los renglones del libro de TODOS los depósitos de UNA sucursal entre dos fechas de negocio. Solo `select`. Aparte de
 * `lecturas-del-libro.ts` por el tamaño del archivo. La sucursal es la del depósito de cada renglón (una transferencia entre sucursales deja en cada una solo su renglón).
 */
export type FiltroDeMovimientosParaExportar = Readonly<{
  sucursalId: SucursalId;
  /** Fechas de NEGOCIO `YYYY-MM-DD`, extremos incluidos. */
  desde: string;
  hasta: string;
  limite: number;
}>;

export type FilaDeMovimientoParaExportar = Readonly<{
  movimientoId: string;
  numero: number;
  fechaDeNegocio: string;
  hechoEn: Date;
  depositoNombre: string;
  clase: ClaseDeMovimiento;
  motivo: string;
  detalle: string | null;
  nombre: string;
  unidadId: string;
  /** Con signo, texto decimal exacto, en la unidad de stock. */
  cantidad: string;
  registradoPor: PersonaId;
  anulado: boolean;
}>;

export interface LecturasParaExportar {
  /** Del más viejo al más nuevo; como mucho `limite` filas. El alcance de sucursales lo verifica quien llama. */
  movimientosDelPeriodo(
    empresa: EmpresaId,
    filtro: FiltroDeMovimientosParaExportar,
  ): Promise<FilaDeMovimientoParaExportar[]>;
}

export function crearLecturasParaExportar(db: Kysely<StockDb>): LecturasParaExportar {
  return {
    async movimientosDelPeriodo(empresa, filtro) {
      const { rows } = await sql<{
        movimiento_id: string;
        numero: number;
        fecha_negocio: string;
        hecho_en: Date;
        deposito_nombre: string;
        clase: string;
        motivo: string;
        detalle: string | null;
        nombre: string;
        unidad_de_stock_id: string;
        cantidad: string;
        registrado_por: string;
        anulado: boolean;
      }>`
        select r.movimiento_id, r.numero, r.fecha_negocio::text as fecha_negocio, r.hecho_en, d.nombre as deposito_nombre,
               m.clase, m.motivo, m.detalle, p.nombre, a.unidad_de_stock_id, r.cantidad::text as cantidad, m.registrado_por,
               exists (select 1 from movimiento_de_stock x where x.empresa_id = m.empresa_id and x.anula_a = m.id) as anulado
          from renglon_de_movimiento r
          join movimiento_de_stock m on m.id = r.movimiento_id and m.empresa_id = r.empresa_id
          join deposito d on d.id = r.deposito_id and d.empresa_id = r.empresa_id
          join articulo_de_stock a on a.id = r.articulo_id and a.empresa_id = r.empresa_id
          join producto p on p.id = a.producto_id and p.empresa_id = a.empresa_id
         where r.empresa_id = ${empresa} and d.sucursal_id = ${filtro.sucursalId}::uuid
           and r.fecha_negocio between ${filtro.desde}::date and ${filtro.hasta}::date
         order by r.fecha_negocio, r.hecho_en, r.movimiento_id, r.numero
         limit ${filtro.limite}`.execute(db);
      return rows.map((f) => ({
        movimientoId: f.movimiento_id,
        numero: f.numero,
        fechaDeNegocio: f.fecha_negocio,
        hechoEn: f.hecho_en,
        depositoNombre: f.deposito_nombre,
        clase: claseDeMovimientoGuardada(f.clase),
        motivo: f.motivo,
        detalle: f.detalle,
        nombre: f.nombre,
        unidadId: f.unidad_de_stock_id,
        cantidad: f.cantidad,
        registradoPor: f.registrado_por as PersonaId,
        anulado: f.anulado,
      }));
    },
  };
}
