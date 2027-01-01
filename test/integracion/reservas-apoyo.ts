import { crearRepositorioDeMovimientosDeDinero, type CajaDb } from "../../src/modulos/caja/publico";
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
import {
  crearRepositorioDeEmpresas,
  crearRepositorioDeSucursales,
  type EmpresasDb,
} from "../../src/modulos/empresas/publico";
import {
  crearCasosDeUsoDeReservas,
  crearConsultasDeReservas,
  crearRepositoriosDeReservas,
  SALDO_SIN_IMPORTE,
  type TxDeReservas,
} from "../../src/modulos/reservas/publico";
import { crearRepositoriosDeClientes } from "../../src/modulos/clientes/publico";
import { crearRepositoriosDeTarifas } from "../../src/modulos/tarifas/publico";
import {
  crearRepositorioDeProductos,
  type CatalogoDb,
  type RepositorioDeProductos,
} from "../../src/modulos/catalogo/publico";
import {
  crearRepositorioDeCuentasDeClientes,
  crearRepositorioDeFacturasCargadas,
  type CuentaDelClienteDb,
} from "../../src/modulos/cuenta_corriente/publico";
import { armarDerechosEnTx } from "../../src/composicion/tx-de-caja";
import {
  crearLecturasDeComprobantes,
  crearLecturasDeFacturasParaCargar,
  type FiscalDb,
} from "../../src/modulos/fiscal/publico";
import { crearRepositorioDeTenants, type TenantsDb } from "../../src/modulos/tenants/publico";
import {
  personaId,
  type EmpresaId,
  type PersonaId,
  type TenantId,
} from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearEmpresaActiva, type TxDePrueba } from "./entorno";
import type { BaseDePruebas } from "./global";
import {
  crearAsignacionDeBase,
  crearMembresiaDeBase,
  crearPersonaDeBase,
  type RolDePrueba,
} from "./fixtures-identidad";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";

/**
 * Apoyo de las pruebas de integración de Reservas (PR-1: tipos de habitación y habitaciones): una empresa con el módulo `reservas` activado y dentro de su plan (las pruebas usan las reglas reales
 * con el módulo disponible), su gerente u otro rol, y las transacciones con lo que arma la composición (los repositorios
 * del módulo, la auditoría y la autorización) sobre los roles REALES. El escenario lo arma el DUEÑO de la base.
 */

export const REGLAS_DE_RESERVAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    reservas: { ...CATALOGO_DE_MODULOS.reservas, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

/** Fail closed: un módulo sin abrir no opera aunque la empresa lo tenga en su plan y activado. El catálogo real ya tiene `reservas` disponible, así que se cierra acá. */
export const REGLAS_CON_RESERVAS_EN_DESARROLLO: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    reservas: { ...CATALOGO_DE_MODULOS.reservas, estado: "en_desarrollo" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

export type TxDeReservasDePrueba = TxDeReservas &
  Readonly<{ db: Kysely<SinTablas>; productos: RepositorioDeProductos }>;

/** Las transacciones de la puerta de la aplicación. `ajustar` envuelve lo que recibe el trabajo (para inyectar un fallo). */
export function crearEntornoDeReservas(
  base: BaseDePruebas,
  maximoDeConexiones = 4,
  ajustar: (tx: TxDeReservasDePrueba) => TxDeReservasDePrueba = (tx) => tx,
): TransaccionesDePostgres<TxDeReservasDePrueba> {
  const armarTx = (
    db: Kysely<SinTablas>,
    autorizacion: TxDeReservasDePrueba["autorizacion"],
  ): TxDeReservasDePrueba =>
    ajustar({
      db,
      tenants: crearRepositorioDeTenants(db.withTables<TenantsDb>()),
      empresas: crearRepositorioDeEmpresas(db.withTables<EmpresasDb>()),
      sucursales: crearRepositorioDeSucursales(db.withTables<EmpresasDb>()),
      ...crearRepositoriosDeReservas(db),
      movimientosDeDinero: crearRepositorioDeMovimientosDeDinero(db.withTables<CajaDb>()),
      ...crearRepositoriosDeClientes(db),
      ...crearRepositoriosDeTarifas(db),
      tiposPorSucursal: crearRepositoriosDeReservas(db).tiposDeHabitacion,
      productos: crearRepositorioDeProductos(db.withTables<CatalogoDb>()),
      facturasCargadas: crearRepositorioDeFacturasCargadas(db.withTables<CuentaDelClienteDb>()),
      cuentasDeClientes: crearRepositorioDeCuentasDeClientes(db.withTables<CuentaDelClienteDb>()),
      derechos: armarDerechosEnTx(db),
      lecturas: crearLecturasDeComprobantes(db.withTables<FiscalDb>()),
      lecturasDeFacturasParaCargar: crearLecturasDeFacturasParaCargar(db.withTables<FiscalDb>()),
      auditoria: crearAuditoriaDePostgres(db.withTables<AuditoriaDb>()),
      autorizacion,
    });
  return crearTransacciones<TxDeReservasDePrueba>({
    urls: { OPERATIVO: base.app },
    armar: (db) => armarTx(db, crearAutorizacionDePostgres(db.withTables<AutorizacionDb>())),
    armarDeLectura: (db) =>
      armarTx(db, crearAutorizacionDeLecturaDePostgres(db.withTables<AutorizacionDb>())),
    maximoDeConexiones,
    clave: base.clave,
  });
}

export function armarCasosDeReservas(
  entorno: TransaccionesDePostgres<TxDeReservasDePrueba>,
  reglas: ReglasDeEmpresa = REGLAS_DE_RESERVAS,
) {
  return crearCasosDeUsoDeReservas({ transacciones: entorno, reglas });
}

export function armarConsultasDeReservas(
  entorno: TransaccionesDePostgres<TxDeReservasDePrueba>,
  reglas: ReglasDeEmpresa = REGLAS_DE_RESERVAS,
) {
  return crearConsultasDeReservas({ transacciones: entorno, reglas });
}

/** Registrar la salida como lo hace recepción: si queda saldo, confirmando lo que se le mostró (avisa y deja seguir, DEC-RES-174). */
export async function salirIgual(
  casos: Pick<ReturnType<typeof armarCasosDeReservas>, "registrarSalida">,
  ctx: ContextoOperativo,
  estadiaId: string,
) {
  const r = await casos.registrarSalida(ctx, { estadiaId });
  if (r.ok || typeof r.error !== "object" || !("codigo" in r.error)) return r;
  if (r.error.codigo !== "SALIDA_CON_SALDO") return r;
  return casos.registrarSalida(ctx, {
    estadiaId,
    saldoVisto: r.error.saldo ?? SALDO_SIN_IMPORTE,
  });
}

export type MundoDeReservas = Readonly<{
  tenant: TenantId;
  empresa: EmpresaId;
  persona: PersonaId;
  sucursal: string;
  ctx: (ahora?: Date) => ContextoOperativo;
}>;

export type OpcionesDeMundoDeReservas = Readonly<{
  rol?: RolDePrueba;
  /** Módulos del plan. Por defecto, `reservas`. */
  plan?: readonly string[];
  /** Módulos que la empresa activó. Por defecto, los del plan. */
  activados?: readonly string[];
}>;

export async function crearMundoDeReservas(
  entornoBase: TransaccionesDePostgres<TxDePrueba>,
  dueno: pg.Client,
  opciones: OpcionesDeMundoDeReservas = {},
): Promise<MundoDeReservas> {
  const e = await crearEmpresaActiva(entornoBase, {});
  const persona = await crearPersonaDeBase(dueno);
  await crearMembresiaDeBase(dueno, e.empresa, persona.id, opciones.rol ?? "GERENTE");
  const plan = opciones.plan ?? ["reservas"];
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
  const id = personaId(persona.id);
  return {
    tenant: e.tenant,
    empresa: e.empresa,
    persona: id,
    sucursal,
    ctx: (ahora = ahoraDeLaCorrida()) => ({ ...comoEmpresa(e.empresa, id), ahora }),
  };
}

/** Otra persona con un rol en la empresa del mundo: su contexto operativo. Un operador opera solo en la sucursal que se le asigna (por omisión, la del mundo). */
export async function sumarPersonaDeReservas(
  dueno: pg.Client,
  mundo: MundoDeReservas,
  rol: RolDePrueba,
  sucursal: string = mundo.sucursal,
): Promise<(ahora?: Date) => ContextoOperativo> {
  const persona = await crearPersonaDeBase(dueno);
  await crearMembresiaDeBase(dueno, mundo.empresa, persona.id, rol);
  if (rol === "OPERADOR") await crearAsignacionDeBase(dueno, mundo.empresa, persona.id, sucursal);
  const id = personaId(persona.id);
  return (ahora = ahoraDeLaCorrida()) => ({ ...comoEmpresa(mundo.empresa, id), ahora });
}
