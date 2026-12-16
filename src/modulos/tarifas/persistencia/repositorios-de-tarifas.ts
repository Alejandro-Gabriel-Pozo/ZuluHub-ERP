import type { Kysely } from "kysely";
import type { TarifasDb } from "./esquema";
import { crearRepositorioDeTarifas, type RepositorioDeTarifas } from "./repositorio-de-tarifas";

export type RepositoriosDeTarifas = Readonly<{ tarifas: RepositorioDeTarifas }>;

/** Los repositorios del módulo sobre la conexión de UNA transacción (la composición los suma a `TxDeApp`). */
export function crearRepositoriosDeTarifas(db: {
  withTables<T extends object>(): Kysely<T & TarifasDb>;
}): RepositoriosDeTarifas {
  return { tarifas: crearRepositorioDeTarifas(db.withTables<TarifasDb>()) };
}
