import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

export type CursorDeCuentasAbiertas = Readonly<{ entrada: string; estadiaId: string }>;

/**
 * Las estadías con la salida registrada de UNA sucursal, la más nueva primero (por la fecha de entrada). Es solo el listado de candidatas: si la cuenta sigue abierta lo decide `estadoDelFolioEnTx`; acá no se mira plata.
 * Previene: una segunda regla del saldo escrita en SQL. Usa `estadia_por_sucursal_idx`.
 */
export interface RepositorioDeCuentasAbiertas {
  finalizadas(
    empresa: EmpresaId,
    filtro: Readonly<{
      sucursalId: string;
      despuesDe: CursorDeCuentasAbiertas | null;
      limite: number;
    }>,
  ): Promise<readonly CursorDeCuentasAbiertas[]>;
}

export function crearRepositorioDeCuentasAbiertas(
  db: Kysely<ReservasDb>,
): RepositorioDeCuentasAbiertas {
  return {
    async finalizadas(empresa, { sucursalId, despuesDe, limite }) {
      const filas = await sql<{ id: string; entrada: string }>`
        select e.id, e.entrada::text as entrada
          from estadia e
         where e.empresa_id = ${empresa}
           and e.sucursal_id = ${sucursalId}::uuid
           and e.estado = 'FINALIZADA'
           and (${despuesDe?.entrada ?? null}::date is null
                or (e.entrada, e.id) < (${despuesDe?.entrada ?? null}::date, ${despuesDe?.estadiaId ?? null}::uuid))
         order by e.entrada desc, e.id desc
         limit ${limite}`.execute(db);
      return filas.rows.map((f) => ({ estadiaId: f.id, entrada: f.entrada }));
    },
  };
}
