import { randomUUID } from "node:crypto";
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
import { armarDeudaDeLasVentasVinculadas } from "../../src/composicion/deuda-de-las-ventas-vinculadas";
import {
  crearRepositorioDeDocumentos,
  crearRepositorioDeTickets,
  type VentasDb,
} from "../../src/modulos/ventas/publico";
import { armarCuentaDelComprobante } from "../../src/composicion/cuenta-del-comprobante-cargado";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import { crearRepositoriosDeCuentaCorriente } from "../../src/modulos/cuenta_corriente/publico";
import { crearLecturaDeDerechosDeUso } from "../../src/adaptadores/postgres/derechos-de-uso";
import { CATALOGO_DE_PERILLAS } from "../../src/capacidades/planes/perillas";
import { crearLecturaDePlanes, type PlanesDb } from "../../src/modulos/planes/publico";
import { armarPiezasDeFiscalParaVentaSinEmision } from "../../src/composicion/venta-sin-emision-en-tx";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  crearRepositorioDeEmpresas,
  crearRepositorioDeSucursales,
  type EmpresasDb,
} from "../../src/modulos/empresas/publico";
import { crearRepositorioDeTenants, type TenantsDb } from "../../src/modulos/tenants/publico";
import {
  crearCasosDeUsoDeVentaSinEmision,
  crearConsultasDeVentaSinEmision,
  crearRepositoriosDeVentaSinEmision,
  type TxDeVentaSinEmision,
} from "../../src/modulos/venta_sin_emision/publico";
import {
  personaId,
  type EmpresaId,
  type PersonaId,
  type TenantId,
} from "../../src/primitivas/identificadores/marca";
import { abrirSesion, cobrar, crearEscenario, type Escenario } from "./caja-apoyo";
import { comoEmpresa, crearEmpresaActiva, type TxDePrueba } from "./entorno";
import { conAppDe, crearDomicilio, type Mundo } from "./fiscal-apoyo";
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
 * Apoyo de las pruebas de integración de los puntos de venta externos y los conceptos (CVC-2b): una empresa con el módulo `venta_sin_emision` activado y dentro de su plan (el catálogo
 * real lo tiene «en desarrollo»: las pruebas usan las reglas reales con el módulo disponible), su gerente u otro rol, y las transacciones con lo que arma la composición (los repositorios del
 * módulo, la lectura de los puntos del sistema sobre el repositorio real de fiscal, la auditoría y la autorización) sobre los roles REALES. El escenario lo arma el DUEÑO de la base.
 */

export const REGLAS_DE_VENTA_SIN_EMISION: ReglasDeEmpresa = {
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
    const auditoria = crearAuditoriaDePostgres(db.withTables<AuditoriaDb>());
    // La cuenta corriente de las facturas cargadas «a cuenta» (0242), con las mismas piezas que arma la composición.
    const cuentaDelComprobante = armarCuentaDelComprobante(
      {
        ...crearRepositoriosDeCuentaCorriente(db),
        ...armarTxDeSaldos(db),
        auditoria,
        autorizacion,
        derechos: crearLecturaDeDerechosDeUso(crearLecturaDePlanes(db.withTables<PlanesDb>()), {
          catalogoDeModulos: CATALOGO_DE_MODULOS,
          catalogoDePerillas: CATALOGO_DE_PERILLAS,
        }),
      },
      REGLAS_DE_VENTA_SIN_EMISION,
    );
    const repositorios = crearRepositoriosDeVentaSinEmision(db);
    // La deuda de las ventas cuyo cobro se vincula, con las mismas piezas que arma la composición.
    const deudaDeLasVentas = armarDeudaDeLasVentasVinculadas({
      ...repositorios,
      ...crearRepositoriosDeCuentaCorriente(db),
      ...armarTxDeSaldos(db),
      documentos: crearRepositorioDeDocumentos(db.withTables<VentasDb>()),
      tickets: crearRepositorioDeTickets(db.withTables<VentasDb>()),
      auditoria,
    });
    return ajustar({
      cuentaDelComprobante,
      deudaDeLasVentas,
      db,
      tenants: crearRepositorioDeTenants(db.withTables<TenantsDb>()),
      empresas: crearRepositorioDeEmpresas(db.withTables<EmpresasDb>()),
      sucursales: crearRepositorioDeSucursales(db.withTables<EmpresasDb>()),
      ...repositorios,
      ...armarPiezasDeFiscalParaVentaSinEmision(db),
      auditoria,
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

export function armarConsultasDeVentaSinEmision(
  entorno: TransaccionesDePostgres<TxDeVentaSinEmisionDePrueba>,
  reglas: ReglasDeEmpresa = REGLAS_DE_VENTA_SIN_EMISION,
) {
  return crearConsultasDeVentaSinEmision({ transacciones: entorno, reglas });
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
  /** Las perillas del plan (por defecto, ninguna). */
  perillas?: Readonly<Record<string, unknown>>;
  /**
   * La condición frente al IVA del emisor principal, confirmada y vigente desde 2020 (por defecto, responsable inscripto: letras A y B). `null`: sin datos fiscales confirmados
   * (la letra no se puede verificar).
   */
  condicionDelEmisor?: "RESPONSABLE_INSCRIPTO" | "MONOTRIBUTO" | "EXENTO" | null;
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
  const { version } = await crearPlanPublicado(dueno, {
    modulos: [...plan],
    perillas: { ...(opciones.perillas ?? {}) },
  });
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
  const condicion =
    opciones.condicionDelEmisor === undefined
      ? "RESPONSABLE_INSCRIPTO"
      : opciones.condicionDelEmisor;
  if (condicion !== null) {
    await confirmarDatosFiscales(
      dueno,
      e.empresa,
      emisor,
      persona.id,
      1,
      condicion,
      "2020-01-01T03:00:00Z",
    );
  }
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
  // Un operador opera solo en las sucursales que tiene asignadas (gerente y administrador, en todas).
  if (rol === "OPERADOR")
    await crearAsignacionDeBase(dueno, mundo.empresa, persona.id, mundo.sucursal);
  const id = personaId(persona.id);
  return () => ({ ...comoEmpresa(mundo.empresa, id), ahora: ahoraDeLaCorrida() });
}

/** Una versión confirmada de los datos fiscales del emisor (la arma el dueño de la base): su condición frente al IVA rige desde `desde`. */
export async function confirmarDatosFiscales(
  dueno: pg.Client,
  empresa: string,
  emisor: string,
  persona: string,
  numero: number,
  condicion: string,
  desde: string,
): Promise<void> {
  const domicilio = await crearDomicilio(dueno, empresa);
  const id = randomUUID();
  await dueno.query(
    `insert into datos_fiscales (id, empresa_id, emisor_id, razon_social, condicion_iva, domicilio_fiscal_id, inicio_actividades, iibb_numero, iibb_condicion, creado_por)
     values ($1, $2, $3, 'Hotel de prueba SA', $4, $5, '2010-01-01', '901-123456-7', 'LOCAL', $6)`,
    [id, empresa, emisor, condicion, domicilio, persona],
  );
  await dueno.query(
    `update datos_fiscales set estado = 'CONFIRMADA', numero = $3, vigente_desde = $4::timestamptz, confirmada_en = $4::timestamptz - interval '1 day',
            confirmada_por = $2, motivo = 'alta' where id = $1`,
    [id, persona, numero, desde],
  );
}

/** El mundo con la forma del de las pruebas de caja (tenant, empresa, sucursal, persona y emisor), con la sucursal a elección. */
export function comoMundoDeCaja(
  mundo: MundoDeVentaSinEmision,
  sucursal: string = mundo.sucursal,
): Mundo {
  return {
    tenant: mundo.tenant,
    empresa: mundo.empresa,
    cuit: "",
    sucursal,
    persona: mundo.persona,
    emisor: mundo.emisor,
  };
}

export type CobrosDePrueba = Readonly<{
  escenario: Escenario;
  sesion: string;
  /** Los ids de los cobros (los de sus movimientos de caja), en el orden de los importes. */
  cobros: readonly string[];
}>;

/**
 * Cobros en efectivo de una sucursal de la empresa (la de la caja que se abre: por omisión la del mundo), registrados por la aplicación con el contexto firmado de la persona del mundo. El escenario de caja
 * (medios, cuentas y caja) lo arma el dueño de la base una sola vez por empresa y sucursal; pasar el de una vez anterior evita repetirlo.
 */
export async function crearCobrosDePrueba(
  base: BaseDePruebas,
  dueno: pg.Client,
  mundo: MundoDeVentaSinEmision,
  importes: readonly string[],
  opciones: Readonly<{
    escenario?: Escenario;
    sucursal?: string;
    sesion?: string;
  }> = {},
): Promise<CobrosDePrueba> {
  const m = comoMundoDeCaja(mundo, opciones.sucursal);
  const escenario = opciones.escenario ?? (await crearEscenario(dueno, m));
  return conAppDe(base, m, async (s) => {
    // Una caja tiene una sola sesión abierta: las demás tandas de cobros de la misma caja usan la que ya está.
    const abierta =
      opciones.sesion === undefined ? (await abrirSesion(s, escenario)).sesion : opciones.sesion;
    const cobros: string[] = [];
    for (const importe of importes) {
      cobros.push(await cobrar(s, escenario, abierta, { medio: "EFECTIVO", importe }));
    }
    await s.confirmar();
    return { escenario, sesion: abierta, cobros };
  });
}

/**
 * Anula un cobro en la caja: un movimiento ANULACION del mismo importe con signo contrario, en la misma sesión. Caja solo deja anular desde sus pantallas el cobro de un ingreso de dinero y el de un ticket se anula por su ticket;
 * para esta prueba, que solo necesita ver el cobro ya anulado, el dueño de la base lo escribe con los disparadores de la tabla apagados (las restricciones y las claves foráneas siguen).
 */
export async function anularCobroDePrueba(
  dueno: pg.Client,
  mundo: MundoDeVentaSinEmision,
  cobros: CobrosDePrueba,
  cobroId: string,
  importe: string,
): Promise<void> {
  await dueno.query("alter table movimiento_caja disable trigger user");
  try {
    await dueno.query(
      `insert into movimiento_caja (empresa_id, sesion_id, clase, medio_de_pago_id, importe, motivo, anula_a, registrado_en, registrado_por, clave_idempotencia, huella)
       values ($1, $2, 'ANULACION', $3, $4, 'Prueba', $5, now(), $6, $7, $8)`,
      [
        mundo.empresa,
        cobros.sesion,
        cobros.escenario.medios.EFECTIVO,
        `-${importe}`,
        cobroId,
        mundo.persona,
        randomUUID(),
        "a".repeat(64),
      ],
    );
  } finally {
    await dueno.query("alter table movimiento_caja enable trigger user");
  }
}
