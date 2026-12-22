import type { Kysely } from "kysely";
import type { PresupuestosDb } from "./esquema";
import {
  crearRepositorioDePresupuestos,
  type RepositorioDePresupuestos,
} from "./repositorio-de-presupuestos";

export type RepositoriosDePresupuestos = Readonly<{ presupuestos: RepositorioDePresupuestos }>;

/** Los repositorios del módulo sobre la conexión de UNA transacción. */
export function crearRepositoriosDePresupuestos(db: {
  withTables<T extends object>(): Kysely<T & PresupuestosDb>;
}): RepositoriosDePresupuestos {
  return { presupuestos: crearRepositorioDePresupuestos(db.withTables<PresupuestosDb>()) };
}
