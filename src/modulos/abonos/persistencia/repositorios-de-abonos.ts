import type { Kysely } from "kysely";
import type { AbonosDb } from "./esquema";
import { crearRepositorioDeAbonos, type RepositorioDeAbonos } from "./repositorio-de-abonos";

export type RepositoriosDeAbonos = Readonly<{ abonos: RepositorioDeAbonos }>;

/** Los repositorios del módulo sobre la conexión de UNA transacción. */
export function crearRepositoriosDeAbonos(db: {
  withTables<T extends object>(): Kysely<T & AbonosDb>;
}): RepositoriosDeAbonos {
  return { abonos: crearRepositorioDeAbonos(db.withTables<AbonosDb>()) };
}
