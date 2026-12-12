import type { Kysely } from "kysely";
import type { ReservasDb } from "./esquema";
import { crearRepositorioDeBloqueos, type RepositorioDeBloqueos } from "./repositorio-de-bloqueos";
import { crearRepositorioDeEstadias, type RepositorioDeEstadias } from "./repositorio-de-estadias";
import {
  crearRepositorioDeDisponibilidad,
  type RepositorioDeDisponibilidad,
} from "./repositorio-de-disponibilidad";
import {
  crearRepositorioDeHabitaciones,
  type RepositorioDeHabitaciones,
} from "./repositorio-de-habitaciones";
import {
  crearRepositorioDeTiposDeHabitacion,
  type RepositorioDeTiposDeHabitacion,
} from "./repositorio-de-tipos";

export type RepositoriosDeReservas = Readonly<{
  tiposDeHabitacion: RepositorioDeTiposDeHabitacion;
  habitaciones: RepositorioDeHabitaciones;
  bloqueos: RepositorioDeBloqueos;
  estadias: RepositorioDeEstadias;
  disponibilidad: RepositorioDeDisponibilidad;
}>;

/** Los repositorios del módulo sobre la conexión de UNA transacción (la composición los suma a `TxDeApp`). */
export function crearRepositoriosDeReservas(db: {
  withTables<T extends object>(): Kysely<T & ReservasDb>;
}): RepositoriosDeReservas {
  const tablas = db.withTables<ReservasDb>();
  return {
    tiposDeHabitacion: crearRepositorioDeTiposDeHabitacion(tablas),
    habitaciones: crearRepositorioDeHabitaciones(tablas),
    bloqueos: crearRepositorioDeBloqueos(tablas),
    estadias: crearRepositorioDeEstadias(tablas),
    disponibilidad: crearRepositorioDeDisponibilidad(tablas),
  };
}
