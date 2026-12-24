import type { Kysely } from "kysely";
import type { PresupuestosDb } from "./esquema";
import {
  crearRepositorioDeEmisiones,
  type RepositorioDeEmisiones,
} from "./repositorio-de-emisiones";
import {
  crearRepositorioDeReferencias,
  type RepositorioDeReferencias,
} from "./repositorio-de-referencias";
import {
  crearRepositorioDePresupuestos,
  type RepositorioDePresupuestos,
} from "./repositorio-de-presupuestos";
import {
  crearRepositorioDePlantillas,
  type RepositorioDePlantillas,
} from "./repositorio-de-plantillas";

export type RepositoriosDePresupuestos = Readonly<{
  presupuestos: RepositorioDePresupuestos;
  plantillasDePresupuesto: RepositorioDePlantillas;
  emisionesDePresupuesto: RepositorioDeEmisiones;
  referenciasDePresupuesto: RepositorioDeReferencias;
}>;

/** Los repositorios del módulo sobre la conexión de UNA transacción. */
export function crearRepositoriosDePresupuestos(db: {
  withTables<T extends object>(): Kysely<T & PresupuestosDb>;
}): RepositoriosDePresupuestos {
  const conTablas = db.withTables<PresupuestosDb>();
  return {
    presupuestos: crearRepositorioDePresupuestos(conTablas),
    plantillasDePresupuesto: crearRepositorioDePlantillas(conTablas),
    emisionesDePresupuesto: crearRepositorioDeEmisiones(conTablas),
    referenciasDePresupuesto: crearRepositorioDeReferencias(conTablas),
  };
}
