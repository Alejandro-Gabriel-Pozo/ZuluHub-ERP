import { sql, type Kysely } from "kysely";
import { importeATexto, importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  sucursalId,
  type EmpresaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { esUuid } from "../dominio/identificadores";
import type { CategoriaDeSalida } from "../dominio/movimiento-de-dinero";
import type { CajaDb } from "./esquema";

/**
 * Las lecturas de las salidas de dinero con rubro que Compras pide para «Esa salida ya tiene factura» (GS-MARCA). Su propio archivo para que el repositorio de movimientos de dinero no pase el tope de líneas; el
 * repositorio las expone igual (`...crearLecturasDeSalidasConRubro(db)`). Solo lectura, siempre con la empresa en el filtro.
 */
/**
 * Una salida de dinero con rubro tal como la ve Compras para marcarla contra un gasto (GS-MARCA): sin el nombre del tercero ni la referencia. `sucursalId` es la sucursal a la que se IMPUTA (la imputada o, si no hay, la
 * de la caja); `anulada`: su egreso tiene una anulación espejo (la misma regla que el tope de devoluciones).
 */
export type SalidaConRubro = Readonly<{
  id: string;
  sucursalId: SucursalId;
  importe: Importe;
  fechaNegocio: FechaCivil;
  categoria: CategoriaDeSalida;
  rubroId: string;
  motivo: string;
  anulada: boolean;
}>;

/** El rubro de una salida vista desde los movimientos de su sesión; `anulada`: su egreso tiene una anulación espejo. */
export type RubroDeUnMovimiento = Readonly<{
  movimientoId: string;
  rubroId: string;
  importe: Importe;
  anulada: boolean;
}>;

export interface LecturasDeSalidasConRubro {
  /** Las salidas con rubro de UNA sesión (todas, también las anuladas), para mostrar el rubro en la lista de movimientos y totalizar por rubro. Solo lectura, con la empresa en el filtro. */
  rubrosDeLaSesion(empresa: EmpresaId, sesionId: string): Promise<RubroDeUnMovimiento[]>;
  /**
   * Las salidas con rubro, NO anuladas, de ese importe exacto, imputadas a una de esas sucursales y con la fecha de negocio de su sesión a lo sumo `dias` antes o después de `fecha`, de la más reciente a la más antigua
   * (hasta `limite`). Solo lectura, con la empresa en el filtro. Si hay muchas, `limite` corta: Compras no ofrece más que eso.
   */
  salidasConRubroParaMarcar(
    empresa: EmpresaId,
    filtro: Readonly<{
      importe: Importe;
      sucursales: readonly SucursalId[];
      fecha: FechaCivil;
      dias: number;
      limite: number;
    }>,
  ): Promise<SalidaConRubro[]>;
  /** Una salida con rubro por su id (anulada o no); `null` si no existe, es de otra empresa o no es una salida con rubro. Solo lectura. */
  salidaConRubro(empresa: EmpresaId, id: string): Promise<SalidaConRubro | null>;
  /**
   * Las salidas de gasto menor y «otro» NO anuladas cuya jornada de caja (`fecha_negocio`) cae entre `desde` y `hasta` (fechas civiles `AAAA-MM-DD`, ambas incluidas), hasta `limite` filas, por id. Las anteriores a GS-CAJA vienen sin rubro (`rubroId` nulo).
   * Es la lectura del informe de gasto por rubro (GS-4): una sola sentencia, así que una anulación que entra a mitad no deja una salida a medias. Solo lectura, con la empresa en el filtro.
   */
  salidasDeGastoDelPeriodo(
    empresa: EmpresaId,
    filtro: Readonly<{ desde: string; hasta: string; limite: number }>,
  ): Promise<SalidaDeGastoDelPeriodo[]>;
}

/** Una salida de gasto vista por el informe de gasto: la sucursal a la que se imputa (la imputada o, si no hay, la de la caja), su importe y la fecha de su jornada. */
export type SalidaDeGastoDelPeriodo = Readonly<{
  id: string;
  sucursalId: SucursalId;
  importe: Importe;
  fechaNegocio: FechaCivil;
  rubroId: string | null;
}>;

type FilaDeSalidaConRubro = Readonly<{
  id: string;
  sucursal: string;
  importe: string;
  fecha_negocio: string;
  categoria: CategoriaDeSalida;
  rubro_id: string;
  motivo: string;
  anulada: boolean;
}>;

const FECHA_CIVIL = /^\d{4}-\d{2}-\d{2}$/;

const aSalidaConRubro = (f: FilaDeSalidaConRubro): SalidaConRubro => ({
  id: f.id,
  sucursalId: sucursalId(f.sucursal),
  importe: importeDesdeTexto(ARS, f.importe),
  fechaNegocio: f.fecha_negocio as FechaCivil,
  categoria: f.categoria,
  rubroId: f.rubro_id,
  motivo: f.motivo,
  anulada: f.anulada,
});

export function crearLecturasDeSalidasConRubro(db: Kysely<CajaDb>): LecturasDeSalidasConRubro {
  return {
    async rubrosDeLaSesion(empresa, sesionId) {
      if (!esUuid(sesionId)) return [];
      const { rows } = await sql<{
        movimiento_id: string;
        rubro_id: string;
        importe: string;
        anulada: boolean;
      }>`
        select d.movimiento_id, d.rubro_id, d.importe::text as importe,
               exists (select 1 from movimiento_caja a where a.empresa_id = d.empresa_id and a.anula_a = d.movimiento_id and a.clase = 'ANULACION') as anulada
          from movimiento_de_dinero d
         where d.empresa_id = ${empresa}::uuid and d.sesion_id = ${sesionId}::uuid and d.sentido = 'SALIDA'
           and d.rubro_id is not null and d.movimiento_id is not null`.execute(db);
      return rows.map((f) => ({
        movimientoId: f.movimiento_id,
        rubroId: f.rubro_id,
        importe: importeDesdeTexto(ARS, f.importe),
        anulada: f.anulada,
      }));
    },

    async salidasDeGastoDelPeriodo(empresa, filtro) {
      if (!FECHA_CIVIL.test(filtro.desde) || !FECHA_CIVIL.test(filtro.hasta)) {
        throw new RangeError("El período de las salidas tiene que ser de fechas AAAA-MM-DD");
      }
      const { rows } = await sql<{
        id: string;
        sucursal: string;
        importe: string;
        fecha_negocio: string;
        rubro_id: string | null;
      }>`
        select d.id, coalesce(d.sucursal_imputada_id, d.sucursal_id) as sucursal, d.importe::text as importe, s.fecha_negocio::text as fecha_negocio, d.rubro_id
          from movimiento_de_dinero d
          join sesion_caja s on s.id = d.sesion_id and s.empresa_id = d.empresa_id
         where d.empresa_id = ${empresa}::uuid and d.sentido = 'SALIDA' and d.categoria in ('GASTO_MENOR', 'OTRO')
           and s.fecha_negocio between ${filtro.desde}::date and ${filtro.hasta}::date
           and not exists (select 1 from movimiento_caja a where a.empresa_id = d.empresa_id and a.anula_a = d.movimiento_id and a.clase = 'ANULACION')
         order by d.id
         limit ${filtro.limite}::integer`.execute(db);
      return rows.map((f) => ({
        id: f.id,
        sucursalId: sucursalId(f.sucursal),
        importe: importeDesdeTexto(ARS, f.importe),
        fechaNegocio: f.fecha_negocio as FechaCivil,
        rubroId: f.rubro_id,
      }));
    },

    async salidasConRubroParaMarcar(empresa, filtro) {
      if (filtro.sucursales.length === 0) return [];
      const { rows } = await sql<FilaDeSalidaConRubro>`
        select d.id, coalesce(d.sucursal_imputada_id, d.sucursal_id) as sucursal, d.importe::text as importe, s.fecha_negocio::text as fecha_negocio,
               d.categoria, d.rubro_id, d.motivo, false as anulada
          from movimiento_de_dinero d
          join sesion_caja s on s.id = d.sesion_id and s.empresa_id = d.empresa_id
         where d.empresa_id = ${empresa}::uuid and d.sentido = 'SALIDA' and d.rubro_id is not null
           and d.importe = ${importeATexto(filtro.importe)}::numeric
           and coalesce(d.sucursal_imputada_id, d.sucursal_id) = any(${[...filtro.sucursales]}::uuid[])
           and s.fecha_negocio between (${filtro.fecha}::date - ${filtro.dias}::int) and (${filtro.fecha}::date + ${filtro.dias}::int)
           and not exists (select 1 from movimiento_caja a where a.empresa_id = d.empresa_id and a.anula_a = d.movimiento_id and a.clase = 'ANULACION')
         order by s.fecha_negocio desc, d.id
         limit ${filtro.limite}`.execute(db);
      return rows.map(aSalidaConRubro);
    },

    async salidaConRubro(empresa, id) {
      if (!esUuid(id)) return null;
      const { rows } = await sql<FilaDeSalidaConRubro>`
        select d.id, coalesce(d.sucursal_imputada_id, d.sucursal_id) as sucursal, d.importe::text as importe, s.fecha_negocio::text as fecha_negocio,
               d.categoria, d.rubro_id, d.motivo,
               exists (select 1 from movimiento_caja a where a.empresa_id = d.empresa_id and a.anula_a = d.movimiento_id and a.clase = 'ANULACION') as anulada
          from movimiento_de_dinero d
          join sesion_caja s on s.id = d.sesion_id and s.empresa_id = d.empresa_id
         where d.empresa_id = ${empresa}::uuid and d.id = ${id}::uuid and d.sentido = 'SALIDA' and d.rubro_id is not null`.execute(
        db,
      );
      const fila = rows[0];
      return fila === undefined ? null : aSalidaConRubro(fila);
    },
  };
}
