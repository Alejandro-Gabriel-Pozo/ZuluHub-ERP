import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import {
  crearLecturaDeSucursalBloqueada,
  crearRepositorioDeGrupos,
  crearRepositorioDeSucursales,
  type EmpresasDb,
  type LecturaDeSucursalBloqueada,
  type RepositorioDeGrupos,
  type RepositorioDeSucursales,
} from "../modulos/empresas/publico";

/** Lo que la `TxDeApp` suma de sucursales (y sus grupos, 0500). Vive en su archivo, como `tx-de-caja.ts`, para que `conexiones.ts` no pase el tope de líneas. */
export type PiezasDeSucursalesEnTx = Readonly<{
  sucursales: RepositorioDeSucursales;
  grupos: RepositorioDeGrupos;
  /** La sucursal leída con `FOR SHARE`: dar de alta un punto de venta exige que siga abierta (el cierre concurrente espera). */
  sucursalBloqueada: LecturaDeSucursalBloqueada;
}>;

export function armarPiezasDeSucursalesEnTx(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): PiezasDeSucursalesEnTx {
  return {
    sucursales: crearRepositorioDeSucursales(db.withTables<EmpresasDb>()),
    grupos: crearRepositorioDeGrupos(db.withTables<EmpresasDb>()),
    sucursalBloqueada: crearLecturaDeSucursalBloqueada(db.withTables<EmpresasDb>()),
  };
}
