import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

export type CursorDeEstadiasPendientes = Readonly<{ entrada: string; estadiaId: string }>;

/**
 * El PREFILTRO de «Pendientes de facturar»: las estadías de una sucursal que PUEDEN tener algo por facturar. Es un superconjunto a propósito: qué está pendiente lo decide la consulta con las reglas
 * de cada dato (las señas, SOLO `cobrosDeSenaDeLaEstadiaEnTx` menos las que ya tienen su factura). Por eso acá el cobro entra sin mirar si tiene factura o está anulado. Previene: recorrer todas las estadías y que una seña real quede afuera.
 */
export interface RepositorioDePendientesDeFacturar {
  candidatas(
    empresa: EmpresaId,
    filtro: Readonly<{
      sucursalId: string;
      despuesDe: CursorDeEstadiasPendientes | null;
      limite: number;
    }>,
  ): Promise<readonly CursorDeEstadiasPendientes[]>;
}

export function crearRepositorioDePendientesDeFacturar(
  db: Kysely<ReservasDb>,
): RepositorioDePendientesDeFacturar {
  return {
    async candidatas(empresa, { sucursalId, despuesDe, limite }) {
      const filas = await sql<{ id: string; entrada: string }>`
        select e.id, e.entrada::text as entrada
          from estadia e
         where e.empresa_id = ${empresa}
           and e.sucursal_id = ${sucursalId}::uuid
           and (${despuesDe?.entrada ?? null}::date is null
                or (e.entrada, e.id) > (${despuesDe?.entrada ?? null}::date, ${despuesDe?.estadiaId ?? null}::uuid))
           and (
             exists (select 1 from cobro_de_reserva co where co.empresa_id = e.empresa_id and co.estadia_id = e.id)
             or (e.estado in ('EN_CASA', 'FINALIZADA')
                 and exists (select 1 from renglon_pactado r
                              where r.empresa_id = e.empresa_id and r.estadia_id = e.id and r.estado = 'VIGENTE' and r.liquidacion_id is null and r.importe <> 0))
             or exists (select 1 from cargo_de_folio c
                         where c.empresa_id = e.empresa_id and c.estadia_id = e.id and c.anula_cargo_id is null and c.anulado_por_id is null and c.importe <> 0
                           and not exists (select 1 from cargo_facturado cf
                                             join facturacion_de_estadia f on f.id = cf.facturacion_id and f.empresa_id = cf.empresa_id
                                            where cf.empresa_id = c.empresa_id and cf.cargo_id = c.id
                                              and facturacion_de_estadia_sigue_valiendo(f.empresa_id, f.id)))
           )
         order by e.entrada, e.id
         limit ${limite}`.execute(db);
      return filas.rows.map((f) => ({ estadiaId: f.id, entrada: f.entrada }));
    },
  };
}
