import {
  crearRepositorioDeFacturasDeRetencion,
  type RepositorioDeFacturasDeRetencion,
} from "./repositorio-de-facturas-de-retencion";
import { crearRepositorioDeSenas, type RepositorioDeSenasFacturadas } from "./repositorio-de-senas";
import type { Kysely } from "kysely";
import {
  crearRepositorioDeConsultas,
  type RepositorioDeConsultas,
} from "./repositorio-de-consultas";
import {
  crearRepositorioDeProfesionales,
  type RepositorioDeProfesionales,
} from "./repositorio-de-profesionales";
import {
  crearRepositorioDeServicios,
  type RepositorioDeServicios,
} from "./repositorio-de-servicios";
import { crearRepositorioDeTurnos, type RepositorioDeTurnos } from "./repositorio-de-turnos";
import type { ReservasDb } from "./esquema";
import {
  crearRepositorioDeReservasDeMesa,
  type RepositorioDeReservasDeMesa,
} from "./repositorio-de-reservas-de-mesa";
import { crearRepositorioDeBloqueos, type RepositorioDeBloqueos } from "./repositorio-de-bloqueos";
import { crearRepositorioDeArmados, type RepositorioDeArmados } from "./repositorio-de-armados";
import { crearRepositorioDeReservas, type RepositorioDeReservas } from "./repositorio-de-reservas";
import { crearRepositorioDeEstadias, type RepositorioDeEstadias } from "./repositorio-de-estadias";
import { crearRepositorioDeCuenta, type RepositorioDeCuenta } from "./repositorio-de-cuenta";
import { crearRepositorioDeCobros, type RepositorioDeCobros } from "./repositorio-de-cobros";
import {
  crearRepositorioDePoliticas,
  type RepositorioDePoliticas,
} from "./repositorio-de-politicas";
import {
  crearRepositorioDeFacturacion,
  type RepositorioDeFacturacionDeEstadia,
} from "./repositorio-de-facturacion";
import {
  crearRepositorioDePendientesDeFacturar,
  type RepositorioDePendientesDeFacturar,
} from "./repositorio-de-pendientes-de-facturar";
import {
  crearRepositorioDeCuentasAbiertas,
  type RepositorioDeCuentasAbiertas,
} from "./repositorio-de-cuentas-abiertas";
import { crearRepositorioDeFacturaT, type RepositorioDeFacturaT } from "./repositorio-de-factura-t";
import { crearRepositorioDePrecio, type RepositorioDePrecio } from "./repositorio-de-precio";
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
import {
  crearRepositorioDeTiposDeEmpresa,
  type RepositorioDeTiposDeEmpresa,
} from "./repositorio-de-tipos-de-empresa";

export type RepositoriosDeReservas = Readonly<{
  tiposDeHabitacion: RepositorioDeTiposDeHabitacion;
  tiposDeEmpresa: RepositorioDeTiposDeEmpresa;
  habitaciones: RepositorioDeHabitaciones;
  bloqueos: RepositorioDeBloqueos;
  estadias: RepositorioDeEstadias;
  armados: RepositorioDeArmados;
  reservas: RepositorioDeReservas;
  disponibilidad: RepositorioDeDisponibilidad;
  turnos: RepositorioDeTurnos;
  consultas: RepositorioDeConsultas;
  serviciosDeTurno: RepositorioDeServicios;
  profesionales: RepositorioDeProfesionales;
  reservasDeMesa: RepositorioDeReservasDeMesa;
  renglonesPactados: RepositorioDePrecio;
  cuentasDeEstadia: RepositorioDeCuenta;
  cobrosDeEstadia: RepositorioDeCobros;
  politicasDeCancelacion: RepositorioDePoliticas;
  facturacionDeEstadia: RepositorioDeFacturacionDeEstadia;
  pendientesDeFacturar: RepositorioDePendientesDeFacturar;
  cuentasAbiertas: RepositorioDeCuentasAbiertas;
  facturasT: RepositorioDeFacturaT;
  senasFacturadas: RepositorioDeSenasFacturadas;
  retencionesFacturadas: RepositorioDeFacturasDeRetencion;
}>;

/** Los repositorios del módulo sobre la conexión de UNA transacción (la composición los suma a `TxDeApp`). */
export function crearRepositoriosDeReservas(db: {
  withTables<T extends object>(): Kysely<T & ReservasDb>;
}): RepositoriosDeReservas {
  const tablas = db.withTables<ReservasDb>();
  return {
    tiposDeHabitacion: crearRepositorioDeTiposDeHabitacion(tablas),
    tiposDeEmpresa: crearRepositorioDeTiposDeEmpresa(tablas),
    habitaciones: crearRepositorioDeHabitaciones(tablas),
    bloqueos: crearRepositorioDeBloqueos(tablas),
    estadias: crearRepositorioDeEstadias(tablas),
    armados: crearRepositorioDeArmados(tablas),
    reservas: crearRepositorioDeReservas(tablas),
    disponibilidad: crearRepositorioDeDisponibilidad(tablas),
    turnos: crearRepositorioDeTurnos(tablas),
    consultas: crearRepositorioDeConsultas(tablas),
    serviciosDeTurno: crearRepositorioDeServicios(tablas),
    profesionales: crearRepositorioDeProfesionales(tablas),
    reservasDeMesa: crearRepositorioDeReservasDeMesa(tablas),
    renglonesPactados: crearRepositorioDePrecio(tablas),
    cuentasDeEstadia: crearRepositorioDeCuenta(tablas),
    cobrosDeEstadia: crearRepositorioDeCobros(tablas),
    politicasDeCancelacion: crearRepositorioDePoliticas(tablas),
    facturacionDeEstadia: crearRepositorioDeFacturacion(tablas),
    pendientesDeFacturar: crearRepositorioDePendientesDeFacturar(tablas),
    cuentasAbiertas: crearRepositorioDeCuentasAbiertas(tablas),
    facturasT: crearRepositorioDeFacturaT(tablas),
    senasFacturadas: crearRepositorioDeSenas(tablas),
    retencionesFacturadas: crearRepositorioDeFacturasDeRetencion(tablas),
  };
}
