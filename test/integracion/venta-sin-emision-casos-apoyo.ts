import type pg from "pg";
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
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearRepositorioDePuntosDeVenta, type FiscalDb } from "../../src/modulos/fiscal/publico";
import { crearRepositorioDeEmpresas, type EmpresasDb } from "../../src/modulos/empresas/publico";
import { crearRepositorioDeTenants, type TenantsDb } from "../../src/modulos/tenants/publico";
import {
  crearCasosDeUsoDeVentaSinEmision,
  crearRepositoriosDeVentaSinEmision,
  type TxDeVentaSinEmision,
} from "../../src/modulos/venta_sin_emision/publico";
import {
  personaId,
  type EmpresaId,
  type PersonaId,
  type TenantId,
} from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearEmpresaActiva, type TxDePrueba } from "./entorno";
import type { BaseDePruebas } from "./global";
import { crearMembresiaDeBase, crearPersonaDeBase, type RolDePrueba } from "./fixtures-identidad";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";

/**
 * Apoyo de las pruebas de integración de los puntos de venta externos y los conceptos (CVC-2b): una empresa con el módulo `venta_sin_emision` activado y dentro de su plan (el catálogo
 * real lo tiene «en desarrollo»: las pruebas usan las reglas reales con el módulo disponible), su gerente u otro rol, y las transacciones con lo que arma la composición (los repositorios del
 * módulo, la lectura de los puntos del sistema sobre el repositorio real de fiscal, la auditoría y la autorización) sobre los roles REALES. El escenario lo arma el DUEÑO de la base.
 */

const REGLAS_DE_VENTA_SIN_EMISION: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    venta_sin_emision: { ...CATALOGO_DE_MODULOS.venta_sin_emision, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

export type TxDeVentaSinEmisionDePrueba = TxDeVentaSinEmision & Readonly<{ db: Kysely<SinTablas> }>;

/** Las transacciones de la puerta de la aplicación. `ajustar` envuelve lo que recibe el trabajo (para inyectar un fallo o un alcance acotado). */
export function crearEntornoDeVentaSinEmision(
  base: BaseDePruebas,
  maximoDeConexiones = 4,
  ajustar: (tx: TxDeVentaSinEmisionDePrueba) => TxDeVentaSinEmisionDePrueba = (tx) => tx,
): TransaccionesDePostgres<TxDeVentaSinEmisionDePrueba> {
  const armarTx = (
    db: Kysely<SinTablas>,
    autorizacion: TxDeVentaSinEmisionDePrueba["autorizacion"],
  ): TxDeVentaSinEmisionDePrueba => {
    const puntos = crearRepositorioDePuntosDeVenta(db.withTables<FiscalDb>());
    return ajustar({
      db,
      tenants: crearRepositorioDeTenants(db.withTables<TenantsDb>()),
      empresas: crearRepositorioDeEmpresas(db.withTables<EmpresasDb>()),
      ...crearRepositoriosDeVentaSinEmision(db),
      puntosDelSistema: {
        async existeActivo(empresa, emisorId, numero) {
          const delEmisor = await puntos.listarDelEmisor(empresa, emisorId as never);
          return delEmisor.some((p) => p.numero === numero && p.estado === "ACTIVO");
        },
      },
      auditoria: crearAuditoriaDePostgres(db.withTables<AuditoriaDb>()),
      autorizacion,
    });
  };
  return crearTransacciones<TxDeVentaSinEmisionDePrueba>({
    urls: { OPERATIVO: base.app },
    armar: (db) => armarTx(db, crearAutorizacionDePostgres(db.withTables<AutorizacionDb>())),
    armarDeLectura: (db) =>
      armarTx(db, crearAutorizacionDeLecturaDePostgres(db.withTables<AutorizacionDb>())),
    maximoDeConexiones,
    clave: base.clave,
  });
}

export function armarCasosDeVentaSinEmision(
  entorno: TransaccionesDePostgres<TxDeVentaSinEmisionDePrueba>,
  reglas: ReglasDeEmpresa = REGLAS_DE_VENTA_SIN_EMISION,
) {
  return crearCasosDeUsoDeVentaSinEmision({ transacciones: entorno, reglas });
}

export type MundoDeVentaSinEmision = Readonly<{
  tenant: TenantId;
  empresa: EmpresaId;
  persona: PersonaId;
  sucursal: string;
  emisor: string;
  ctx: () => ContextoOperativo;
}>;

export type OpcionesDeMundoDeVentaSinEmision = Readonly<{
  rol?: RolDePrueba;
  /** Módulos del plan. Por defecto, `venta_sin_emision`. */
  plan?: readonly string[];
  /** Módulos que la empresa activó. Por defecto, los del plan. */
  activados?: readonly string[];
}>;

export async function crearMundoDeVentaSinEmision(
  entornoBase: TransaccionesDePostgres<TxDePrueba>,
  dueno: pg.Client,
  opciones: OpcionesDeMundoDeVentaSinEmision = {},
): Promise<MundoDeVentaSinEmision> {
  const e = await crearEmpresaActiva(entornoBase, {});
  const persona = await crearPersonaDeBase(dueno);
  await crearMembresiaDeBase(dueno, e.empresa, persona.id, opciones.rol ?? "GERENTE");
  const plan = opciones.plan ?? ["venta_sin_emision"];
  const { version } = await crearPlanPublicado(dueno, { modulos: [...plan], perillas: {} });
  await asignarPlan(dueno, e.tenant, version, { desdeSegundos: -30 });
  for (const modulo of opciones.activados ?? plan) {
    await dueno.query("insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2)", [
      e.empresa,
      modulo,
    ]);
  }
  const sucursal = (
    await dueno.query<{ id: string }>(
      "select id from sucursal where empresa_id = $1 order by creado_en limit 1",
      [e.empresa],
    )
  ).rows[0]?.id as string;
  const emisor = (
    await dueno.query<{ id: string }>(
      "select id from emisor where empresa_id = $1 and es_principal",
      [e.empresa],
    )
  ).rows[0]?.id as string;
  const id = personaId(persona.id);
  return {
    tenant: e.tenant,
    empresa: e.empresa,
    persona: id,
    sucursal,
    emisor,
    ctx: () => ({ ...comoEmpresa(e.empresa, id), ahora: ahoraDeLaCorrida() }),
  };
}

/** Otra persona con un rol en la empresa del mundo: su contexto operativo. */
export async function sumarPersonaDeVentaSinEmision(
  dueno: pg.Client,
  mundo: MundoDeVentaSinEmision,
  rol: RolDePrueba,
): Promise<() => ContextoOperativo> {
  const persona = await crearPersonaDeBase(dueno);
  await crearMembresiaDeBase(dueno, mundo.empresa, persona.id, rol);
  const id = personaId(persona.id);
  return () => ({ ...comoEmpresa(mundo.empresa, id), ahora: ahoraDeLaCorrida() });
}
