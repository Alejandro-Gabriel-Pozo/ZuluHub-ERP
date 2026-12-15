import { crearLecturasParaCargar, type LecturasParaCargar } from "./lecturas-para-cargar";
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
  crearLecturasDeComprobantes,
  type LecturasDeComprobantes,
} from "./lecturas-de-comprobantes";
import { crearLecturasDeControles, type LecturasDeControles } from "./lecturas-de-controles";
import { crearRepositorioDeVinculos, type RepositorioDeVinculos } from "./repositorio-de-vinculos";
import {
  crearRepositorioDeImportaciones,
  type RepositorioDeImportaciones,
} from "./repositorio-de-importaciones";
import {
  crearRepositorioDePuntosExternos,
  type RepositorioDePuntosExternos,
} from "./repositorio-de-puntos";

export type RepositoriosDeVentaSinEmision = Readonly<{
  puntosExternos: RepositorioDePuntosExternos;
  conceptosDeVentaCargada: RepositorioDeConceptos;
  comprobantesCargados: RepositorioDeComprobantesCargados;
  vinculosDeCobros: RepositorioDeVinculos;
  importaciones: RepositorioDeImportaciones;
  lecturasDeControles: LecturasDeControles;
  lecturasDeComprobantes: LecturasDeComprobantes;
  lecturasParaCargar: LecturasParaCargar;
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
    vinculosDeCobros: crearRepositorioDeVinculos(tablas),
    importaciones: crearRepositorioDeImportaciones(tablas),
    lecturasDeControles: crearLecturasDeControles(tablas),
    lecturasDeComprobantes: crearLecturasDeComprobantes(tablas),
    lecturasParaCargar: crearLecturasParaCargar(tablas),
  };
}
