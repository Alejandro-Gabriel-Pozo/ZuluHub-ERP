import type { Kysely } from "kysely";
import type { VentaSinEmisionDb } from "./esquema";
import {
  crearRepositorioDeConceptos,
  type RepositorioDeConceptos,
} from "./repositorio-de-conceptos";
import {
  crearRepositorioDeComprobantesCargados,
  type RepositorioDeComprobantesCargados,
} from "./repositorio-de-comprobantes";
import {
  crearRepositorioDePuntosExternos,
  type RepositorioDePuntosExternos,
} from "./repositorio-de-puntos";

export type RepositoriosDeVentaSinEmision = Readonly<{
  puntosExternos: RepositorioDePuntosExternos;
  conceptosDeVentaCargada: RepositorioDeConceptos;
  comprobantesCargados: RepositorioDeComprobantesCargados;
}>;

/** Los repositorios del módulo sobre la conexión de UNA transacción (la composición los suma a `TxDeApp`). */
export function crearRepositoriosDeVentaSinEmision(db: {
  withTables<T extends object>(): Kysely<T & VentaSinEmisionDb>;
}): RepositoriosDeVentaSinEmision {
  const tablas = db.withTables<VentaSinEmisionDb>();
  return {
    puntosExternos: crearRepositorioDePuntosExternos(tablas),
    conceptosDeVentaCargada: crearRepositorioDeConceptos(tablas),
    comprobantesCargados: crearRepositorioDeComprobantesCargados(tablas),
  };
}
