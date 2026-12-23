import type { Kysely } from "kysely";
import {
  crearAuditoriaDePostgres,
  type AuditoriaDb,
} from "../../src/adaptadores/postgres/auditoria";
import {
  crearAutorizacionDeLecturaDePostgres,
  crearAutorizacionDePostgres,
  type AutorizacionDb,
} from "../../src/adaptadores/postgres/autorizacion";
import {
  crearTransacciones,
  type SinTablas,
  type TransaccionesDePostgres,
} from "../../src/adaptadores/postgres/transacciones";
import { armarMembreteDePresupuesto } from "../../src/composicion/membrete-de-presupuesto";
import { crearRepositoriosDeCatalogo } from "../../src/modulos/catalogo/publico";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { crearRepositorioDeEmpresas, type EmpresasDb } from "../../src/modulos/empresas/publico";
import {
  crearRepositoriosDePresupuestos,
  type TxDePresupuestos,
} from "../../src/modulos/presupuestos/publico";
import { crearRepositorioDeTenants, type TenantsDb } from "../../src/modulos/tenants/publico";
import type { BaseDePruebas } from "./global";

/** Apoyo de las pruebas de los casos de uso de Presupuestos: las reglas con el módulo abierto o cerrado y las transacciones reales. */
export const ABIERTO: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    presupuestos: { ...CATALOGO_DE_MODULOS.presupuestos, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};
export const CERRADO: ReglasDeEmpresa = {
  catalogo: CATALOGO_DE_MODULOS,
  permisos: PERMISOS_DE_EMPRESA,
};

export type TxDePrueba = TxDePresupuestos;

export function crearEntorno(
  b: BaseDePruebas,
  ajustar: (tx: TxDePrueba) => TxDePrueba,
): TransaccionesDePostgres<TxDePrueba> {
  const armarTx = (db: Kysely<SinTablas>, autorizacion: TxDePrueba["autorizacion"]): TxDePrueba =>
    ajustar({
      tenants: crearRepositorioDeTenants(db.withTables<TenantsDb>()),
      empresas: crearRepositorioDeEmpresas(db.withTables<EmpresasDb>()),
      ...crearRepositoriosDePresupuestos(db),
      membreteDePresupuesto: armarMembreteDePresupuesto(db, crearRepositoriosDeCatalogo(db)),
      auditoria: crearAuditoriaDePostgres(db.withTables<AuditoriaDb>()),
      autorizacion,
    });
  return crearTransacciones<TxDePrueba>({
    urls: { OPERATIVO: b.app },
    armar: (db) => armarTx(db, crearAutorizacionDePostgres(db.withTables<AutorizacionDb>())),
    armarDeLectura: (db) =>
      armarTx(db, crearAutorizacionDeLecturaDePostgres(db.withTables<AutorizacionDb>())),
    maximoDeConexiones: 8,
    clave: b.clave,
  });
}
