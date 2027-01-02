import type { Kysely } from "kysely";
import type { AgenciasDb } from "./esquema";
import { crearRepositorioDeAgencias, type RepositorioDeAgencias } from "./repositorio-de-agencias";
import {
  crearRepositorioDeAsignaciones,
  type RepositorioDeAsignaciones,
} from "./repositorio-de-asignaciones";
import {
  crearRepositorioDeLiquidaciones,
  type RepositorioDeLiquidaciones,
} from "./repositorio-de-liquidaciones";

export type RepositoriosDeAgencias = Readonly<{
  agencias: RepositorioDeAgencias;
  asignacionesDeAgencia: RepositorioDeAsignaciones;
  liquidacionesDeAgencia: RepositorioDeLiquidaciones;
}>;

/** Los repositorios del módulo sobre la conexión de UNA transacción. */
export function crearRepositoriosDeAgencias(db: {
  withTables<T extends object>(): Kysely<T & AgenciasDb>;
}): RepositoriosDeAgencias {
  const tablas = db.withTables<AgenciasDb>();
  return {
    agencias: crearRepositorioDeAgencias(tablas),
    asignacionesDeAgencia: crearRepositorioDeAsignaciones(tablas),
    liquidacionesDeAgencia: crearRepositorioDeLiquidaciones(tablas),
  };
}
