import { sql, type Kysely } from "kysely";
import {
  sucursalId,
  type EmpresaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import { aFila, resumenDelListado } from "./filas-de-listado";
import type { ClaveDeListado, FilaDeListado } from "./lecturas-de-comprobantes";
import type { FiscalDb } from "./tablas";

/**
 * La lectura del listado de comprobantes de UN cliente en varias sucursales (solo lee). Se pagina como el listado de una sucursal, por la clave `(creado_en, id)` y sin `OFFSET`, y comparte con él cómo se
 * lee una fila (`filas-de-listado.ts`). Todo filtra por empresa aunque la RLS ya lo imponga, y una lista de sucursales vacía no lee nada: nunca se vuelve «todas».
 */

/**
 * Lo que pide el listado «de un cliente»: los comprobantes cuyo receptor es esa parte (`receptor_parte_id`) en CUALQUIERA de las
 * sucursales dadas. Las sucursales las resuelve el servidor desde el alcance de la persona; esta lectura no las amplía ni las
 * adivina: sin ninguna, no devuelve nada. Oculta los `DESCARTADO` (nunca existieron para ARCA), como el listado por sucursal.
 */
export type FiltroDeClientes = Readonly<{
  /** La parte receptora. Solo coincide la de la MISMA empresa (se filtra por empresa aunque la RLS ya lo imponga). */
  parteId: string;
  sucursalIds: readonly SucursalId[];
  despuesDe: ClaveDeListado | null;
  limite: number;
}>;

/** Una fila del listado de un cliente: la del listado por sucursal más la sucursal en la que se emitió. */
export type FilaDeCliente = FilaDeListado & Readonly<{ sucursalId: SucursalId }>;

export type PaginaDeFilasDeCliente = Readonly<{
  filas: readonly FilaDeCliente[];
  hayMas: boolean;
}>;

export function crearLecturaDeUnCliente(db: Kysely<FiscalDb>) {
  return {
    async listarDeUnCliente(
      empresa: EmpresaId,
      filtro: FiltroDeClientes,
    ): Promise<PaginaDeFilasDeCliente> {
      // Fallar cerrado: una lista de sucursales vacía no se convierte en «todas» (un `IN ()` ni siquiera es SQL válido).
      if (filtro.sucursalIds.length === 0) return { filas: [], hayMas: false };
      let consulta = resumenDelListado(db)
        .select("sucursal_id")
        .where("empresa_id", "=", empresa)
        .where("receptor_parte_id", "=", filtro.parteId)
        .where("sucursal_id", "in", [...filtro.sucursalIds])
        .where("estado", "<>", "DESCARTADO");
      if (filtro.despuesDe !== null) {
        const { creadoEn, id } = filtro.despuesDe;
        consulta = consulta.where((eb) =>
          eb.or([
            sql<boolean>`creado_en < ${creadoEn}::timestamptz`,
            eb.and([sql<boolean>`creado_en = ${creadoEn}::timestamptz`, eb("id", ">", id)]),
          ]),
        );
      }
      const filas = await consulta
        .orderBy("creado_en", "desc")
        .orderBy("id")
        .limit(filtro.limite + 1)
        .execute();
      return {
        filas: filas.slice(0, filtro.limite).map((f) => {
          // `sucursal_id` es nulo solo en una carga que apagó los disparadores; el filtro `IN` ya lo excluye.
          if (f.sucursal_id === null) throw new RangeError("comprobante sin sucursal en la base");
          return { ...aFila(f), sucursalId: sucursalId(f.sucursal_id) };
        }),
        hayMas: filas.length > filtro.limite,
      };
    },
  };
}
