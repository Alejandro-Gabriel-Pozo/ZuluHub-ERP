import type { Kysely } from "kysely";
import {
  crearRepositorioDeSaldos,
  type RepositorioDeSaldos,
  type SaldosDb,
} from "../../saldos_de_partes/publico";
import type { CuentaDelClienteDb } from "./esquema";
import {
  crearRepositorioDeNotasAplicadas,
  type RepositorioDeNotasAplicadas,
} from "./repositorio-de-notas-aplicadas";
import {
  crearRepositorioDeFacturasCargadas,
  type RepositorioDeFacturasCargadas,
} from "./repositorio-de-facturas-cargadas";
import {
  crearRepositorioDeCompensaciones,
  type RepositorioDeCompensaciones,
} from "./repositorio-de-compensaciones";
import {
  crearRepositorioDeCuentasDeClientes,
  type RepositorioDeCuentasDeClientes,
} from "./repositorio-de-cuentas";

import {
  crearRepositorioDeComprobantesACuenta,
  type RepositorioDeComprobantesACuenta,
} from "./repositorio-de-comprobantes-a-cuenta";
import {
  crearRepositorioDeSaldosIniciales,
  type RepositorioDeSaldosIniciales,
} from "./repositorio-de-saldos-iniciales";

export type RepositoriosDeCuentaCorriente = Readonly<{
  cuentasDeClientes: RepositorioDeCuentasDeClientes;
  /** La lectura del libro de saldos (los saldos derivados): este módulo no escribe asientos. */
  saldos: RepositorioDeSaldos;
  /** C1 (0199): la marca de las notas de crédito ya aplicadas a la cuenta del cliente. */
  notasAplicadas: RepositorioDeNotasAplicadas;
  /** A (0209): la marca de las facturas emitidas a mano ya cargadas a la cuenta del cliente. */
  facturasCargadas: RepositorioDeFacturasCargadas;
  /** 0242: la marca de los comprobantes cargados a mano que dejaron su cargo en la cuenta. */
  comprobantesACuenta: RepositorioDeComprobantesACuenta;
  /** C (0211): las compensaciones entre las dos cuentas de una misma parte. */
  compensaciones: RepositorioDeCompensaciones;
  /** 0277: lo que cada cliente ya debía al empezar. */
  saldosIniciales: RepositorioDeSaldosIniciales;
}>;

/** Los repositorios del módulo sobre la conexión de UNA transacción (la composición los suma a `TxDeApp`). */
export function crearRepositoriosDeCuentaCorriente(db: {
  withTables<T extends object>(): Kysely<T & CuentaDelClienteDb & SaldosDb>;
}): RepositoriosDeCuentaCorriente {
  const tablas = db.withTables<CuentaDelClienteDb & SaldosDb>();
  return {
    cuentasDeClientes: crearRepositorioDeCuentasDeClientes(tablas),
    saldos: crearRepositorioDeSaldos(tablas),
    notasAplicadas: crearRepositorioDeNotasAplicadas(tablas),
    facturasCargadas: crearRepositorioDeFacturasCargadas(tablas),
    comprobantesACuenta: crearRepositorioDeComprobantesACuenta(tablas),
    compensaciones: crearRepositorioDeCompensaciones(tablas),
    saldosIniciales: crearRepositorioDeSaldosIniciales(tablas),
  };
}
