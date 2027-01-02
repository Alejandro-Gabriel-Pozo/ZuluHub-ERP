import {
  crearRepositorioDeCuentasMostradas,
  type RepositorioDeCuentasMostradas,
} from "../../src/modulos/salon/persistencia/repositorio-de-cuentas-mostradas";
import type { SalonDb } from "../../src/modulos/salon/persistencia/esquema";
import { facturacionSinCobrarEnTx } from "../../src/composicion/facturacion-sin-cobrar";
import { afterAll } from "vitest";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import pg from "pg";
import type { Kysely } from "kysely";
import { sql } from "kysely";
import { instalarClaveDeContexto } from "../../src/adaptadores/postgres/contexto-firmado";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import {
  crearTransacciones,
  type SinTablas,
  type TransaccionesDePostgres,
} from "../../src/adaptadores/postgres/transacciones";
import type {
  ActorDePlataforma,
  Contexto,
  ContextoDeSesion,
  ContextoOperativo,
} from "../../src/contexto/contexto";
import { type Cuit } from "../../src/primitivas/identificacion-fiscal/cuit";
import {
  personaId,
  type EmpresaId,
  type SucursalId,
  type MarcaComercialId,
  type PersonaId,
  type TenantId,
  type UsuarioAuthId,
} from "../../src/primitivas/identificadores/marca";
import {
  crearLecturaDeTicketsParaCuentas,
  crearRepositorioDeCuentas,
  crearRepositorioDeLineasDeConjunto,
  crearRepositorioDeDocumentos,
  crearRepositorioDeServicios,
  hayServicioPorCerrar,
  crearRepositorioDeLecturas,
  crearRepositorioDeTickets,
  type LecturaDeTicketsParaCuentas,
  type LecturasDeVentas,
  type RepositorioDeCuentas,
  type RepositorioDeLineasDeConjunto,
  type RepositorioDeServicios,
  type RepositorioDeDocumentos,
  type RepositorioDeTickets,
  type VentasDb,
  type SaldadoDeVentas,
} from "../../src/modulos/ventas/publico";
import {
  crearRepositoriosDeClientes,
  type RepositoriosDeClientes,
} from "../../src/modulos/clientes/publico";
import {
  crearRepositorioDeJornadas,
  type CierreDb,
  type RepositorioDeJornadas,
} from "../../src/modulos/cierre/publico";
import {
  crearRepositorioDeEmpresas,
  type RepositorioDeInterruptores,
  crearRepositorioDeGrupos,
  crearRepositorioDeSucursales,
  type EmpresasDb,
  type RepositorioDeEmpresas,
  type RepositorioDeGrupos,
  type RepositorioDeSucursales,
} from "../../src/modulos/empresas/publico";
import {
  crearRepositorioDeAsignaciones,
  crearRepositorioDeInvitaciones,
  crearRepositorioDeMembresias,
  crearRepositorioDePersonas,
  crearRepositorioDeRoles,
  crearRepositorioDeTraspasos,
  type IdentidadDb,
  type TxDeIdentidad,
} from "../../src/modulos/identidad/publico";
import {
  crearRepositorioDeTenants,
  type RepositorioDeTenants,
  type TenantsDb,
} from "../../src/modulos/tenants/publico";
import {
  crearAutorizacionDeLecturaDePostgres,
  crearAutorizacionDePostgres,
  type AutorizacionDb,
} from "../../src/adaptadores/postgres/autorizacion";
import {
  crearAuditoriaDePostgres,
  crearConstanciaSinRepetirDePostgres,
  type AuditoriaDb,
} from "../../src/adaptadores/postgres/auditoria";
import {
  crearNivelesDeControlDePostgres,
  type NivelesDeControlDb,
} from "../../src/adaptadores/postgres/niveles-de-control";
import type { NivelesDeControl } from "../../src/capacidades/controles/niveles";
import {
  crearAuditoriaDePlataformaDePostgres,
  type AuditoriaDePlataformaDb,
} from "../../src/adaptadores/postgres/auditoria-de-plataforma";
import {
  crearAutorizacionDePlataformaDePostgres,
  type AutorizacionDePlataformaDb,
} from "../../src/adaptadores/postgres/autorizacion-de-plataforma";
import { crearAdminsDePostgres, type AdminsDb } from "../../src/adaptadores/postgres/admins";
import {
  crearIdempotenciaDePostgres,
  type IdempotenciaDb,
} from "../../src/adaptadores/postgres/idempotencia";
import {
  crearReferenciasDeErrorDePostgres,
  type ReferenciasDeErrorDb,
} from "../../src/adaptadores/postgres/referencias-de-error";
import { crearTrabajosDePostgres, type TrabajosDb } from "../../src/adaptadores/postgres/trabajos";
import { crearColaDePostgres, type ColaDb } from "../../src/adaptadores/postgres/cola-de-trabajos";
import {
  crearLecturasDeSesionDePostgres,
  type SesionDb,
} from "../../src/adaptadores/postgres/sesion";
import type { AdminsDePlataforma } from "../../src/puertos/admins-de-plataforma";
import type { ConstanciaSinRepetir } from "../../src/puertos/auditoria";
import { armarNotaDeCreditoPendiente } from "../../src/composicion/facturacion-de-la-cobranza";
import type { AuditoriaDePlataforma } from "../../src/puertos/auditoria-de-plataforma";
import type { CargaDeAutorizacionDePlataforma } from "../../src/puertos/autorizacion-de-plataforma";
import type { CargaDeAutorizacion } from "../../src/puertos/autorizacion";
import type { ColaDeTrabajos } from "../../src/puertos/cola-de-trabajos";
import {
  crearRepositorioDeOpciones,
  crearRepositorioDePrecios,
  crearRepositorioDePresentaciones,
  crearRepositorioDeCartas,
  crearRepositorioDeCuentasDeImagen,
  crearRepositorioDeConjuntoEnLaCarta,
  crearRepositorioDeDisponibilidad,
  crearRepositorioDeFamilias,
  type RepositorioDeFamilias,
  crearRepositorioDeFichasDeOpcion,
  type RepositorioDeFichasDeOpcion,
  crearRepositorioDeSecciones,
  crearRepositorioDeClasificacion,
  crearRepositorioDeCodigos,
  crearRepositorioDeUnidades,
  crearLectorDeCarta,
  type RepositorioDeCartas,
  type RepositorioDeCuentasDeImagen,
  type RepositorioDeConjuntoEnLaCarta,
  type RepositorioDeDisponibilidad,
  type RepositorioDeSecciones,
  type RepositorioDeClasificacion,
  type RepositorioDeCodigos,
  type RepositorioDeUnidades,
  type LectorDeCarta,
  crearRepositorioDeProductos,
  crearRepositorioDeConjuntos,
  type RepositorioDeConjuntos,
  type CatalogoDb,
  type RepositorioDeOpciones,
  type RepositorioDePrecios,
  type RepositorioDePresentaciones,
  type RepositorioDeProductos,
} from "../../src/modulos/catalogo/publico";
import {
  crearLecturasParaRevisar,
  crearRepositorioDeRevisiones,
  type LecturasParaRevisar,
  type RepositorioDeRevisiones,
} from "../../src/modulos/revision/publico";
import {
  armarDerechosEnTx,
  armarPiezasDeCajaEnTx,
  type PiezasDeCajaEnTx,
} from "../../src/composicion/tx-de-caja";
import {
  armarTicketsConComprobanteCargado,
  type TicketsConComprobanteCargado,
} from "../../src/composicion/tickets-con-comprobante-cargado";
import { armarSaldadoDeVentas } from "../../src/composicion/saldado-de-ventas";
import { armarVentasDeLaCompensacion } from "../../src/composicion/ventas-de-la-compensacion";
import type { VentasDeLaCompensacion } from "../../src/modulos/cuenta_corriente/publico";
import {
  crearLecturaDeSucursalBloqueada,
  type LecturaDeSucursalBloqueada,
  crearRepositorioDeInterruptores,
} from "../../src/modulos/empresas/publico";
import type { LecturasDeSesion } from "../../src/puertos/sesion";
import type { IdempotenciaDePlataforma } from "../../src/puertos/idempotencia";
import type { ReferenciasDeError } from "../../src/puertos/referencias-de-error";
import { MARCA_PRINCIPAL_DE_PRUEBA } from "../utilidades/marcas";
import { ADMIN_DE_PRUEBA, sembrarAdminsDePrueba } from "./admins-de-prueba";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";
import type { BaseDePruebas } from "./global";
import { OPCIONES_DE_BASE, fijarLaZonaDeLaBase } from "./opciones-de-base";

/**
 * Armado común de las pruebas de integración. Lo que recibe un trabajo de prueba es lo que
 * armaría la composición real: los repositorios de los módulos más el `db` crudo para consultas
 * de verificación.
 */

export type TxDePrueba = Readonly<{
  constancias: ConstanciaSinRepetir;
  /** Consultas de verificación sin tipar. */
  db: Kysely<SinTablas>;
  tenants: RepositorioDeTenants;
  empresas: RepositorioDeEmpresas;
  interruptoresDeEmpresa: RepositorioDeInterruptores;
  sucursales: RepositorioDeSucursales;
  grupos: RepositorioDeGrupos;
  /** La jornada de la sucursal y la foto de sus controles (E3b, 0026). */
  jornadas: RepositorioDeJornadas;
  /** «Para revisar»: lectura sobre la auditoría. */
  paraRevisar: LecturasParaRevisar;
  revisiones: RepositorioDeRevisiones;
  /** Lo de caja (E3) que necesita ventas para cobrar sobre la misma transacción. */
  sucursalBloqueada: LecturaDeSucursalBloqueada;
  /** Ventas (E4, 0028). */
  cuentas: RepositorioDeCuentas;
  cuentasMostradas: RepositorioDeCuentasMostradas;
  lineasDeConjunto: RepositorioDeLineasDeConjunto;
  /** El servicio de la sucursal (0119). */
  servicios: RepositorioDeServicios;
  hayServicioAbierto: (empresa: EmpresaId, sucursal: SucursalId) => Promise<boolean>;
  tickets: RepositorioDeTickets;
  ticketAnuladoDeLaCobranza: (empresa: EmpresaId, cobranza: string) => Promise<boolean | null>;
  bloquearTicketDeLaCobranza: (empresa: EmpresaId, cobranza: string) => Promise<boolean>;
  /** El puntero ticket → comprobante (E1, 0029). */
  documentos: RepositorioDeDocumentos;
  lecturasDeVentas: LecturasDeVentas;
  /** CC-5: el ticket detrás de un movimiento de la cuenta corriente. */
  ticketsParaCuentas: LecturaDeTicketsParaCuentas;
  /** La cola de trabajos del procesador (H5); se usa con el contexto `TRABAJOS`. */
  cola: ColaDeTrabajos;
  /** Puertos de plataforma (H5 P4): el actor sale del contexto de la transacción. */
  auditoriaDePlataforma: AuditoriaDePlataforma;
  idempotencia: IdempotenciaDePlataforma;
  autorizacionDePlataforma: CargaDeAutorizacionDePlataforma;
  admins: AdminsDePlataforma;
  referenciasDeError: ReferenciasDeError;
  /**
   * El nivel vigente de cada control (tramo previo común): el mismo adaptador que la composición, pero
   * con cualquier texto como clave (el catálogo real de controles todavía está vacío).
   */
  niveles: NivelesDeControl<string>;
  /** Lo que lee la puerta `SESION` (W3a): la persona del usuario y sus empresas. */
  sesion: LecturasDeSesion;
  /** Catálogo (E2): los repositorios que arma la composición. */
  productos: RepositorioDeProductos;
  conjuntos: RepositorioDeConjuntos;
  opciones: RepositorioDeOpciones;
  precios: RepositorioDePrecios;
  presentacionesDeProducto: RepositorioDePresentaciones;
  /** La carta pública, el botón «Ocultar» y las secciones (0043 y T2 de la carta real). */
  cartasPublicas: RepositorioDeCartas;
  cuentasDeImagen: RepositorioDeCuentasDeImagen;
  disponibilidadDeProductos: RepositorioDeDisponibilidad;
  conjuntosEnLaCarta: RepositorioDeConjuntoEnLaCarta;
  familias: RepositorioDeFamilias;
  fichasDeOpcion: RepositorioDeFichasDeOpcion;
  seccionesDeCarta: RepositorioDeSecciones;
  /** La clasificación comercial (0045, A2b). */
  clasificacion: RepositorioDeClasificacion;
  /** Los códigos de producto (asignación masiva). */
  codigos: RepositorioDeCodigos;
  /** Las unidades de medida (lista global, solo lectura). */
  unidades: RepositorioDeUnidades;
  lectorDeCarta: LectorDeCarta;
}> &
  /** Las partes (clientes): ventas valida y muestra el cliente cargado al ticket (R2 mínimo, 0107). */
  RepositoriosDeClientes &
  PiezasDeCajaEnTx &
  /** Los tickets con un cobro vinculado a un comprobante cargado (CVC-4a): «Pendientes de facturar» de ventas los descarta. */
  Readonly<{ ticketsConComprobanteCargado: TicketsConComprobanteCargado }> &
  Readonly<{ saldadoDeVentas: SaldadoDeVentas }> &
  Readonly<{ ventasDeLaCompensacion: VentasDeLaCompensacion }> &
  Readonly<{ notaDeCreditoPendiente: ReturnType<typeof armarNotaDeCreditoPendiente> }> &
  Readonly<{ facturacionSinCobrar: ReturnType<typeof facturacionSinCobrarEnTx> }> &
  TxDeIdentidad;

/**
 * `ajustar` envuelve lo que recibe el trabajo (para inyectar una falla o una barrera en las pruebas
 * de concurrencia); sin él, es exactamente lo que armaría la composición.
 */
export function crearEntornoDePrueba(
  base: BaseDePruebas,
  maximoDeConexiones = 5,
  ajustar: (tx: TxDePrueba) => TxDePrueba = (tx) => tx,
  plazoParaConseguirConexionEnMs?: number,
): TransaccionesDePostgres<TxDePrueba> {
  const armarTx = (
    db: Kysely<SinTablas>,
    contexto: Contexto,
    autorizacion: CargaDeAutorizacion,
  ): TxDePrueba =>
    ajustar({
      db,
      tenants: crearRepositorioDeTenants(db.withTables<TenantsDb>()),
      empresas: crearRepositorioDeEmpresas(db.withTables<EmpresasDb>()),
      sucursales: crearRepositorioDeSucursales(db.withTables<EmpresasDb>()),
      grupos: crearRepositorioDeGrupos(db.withTables<EmpresasDb>()),
      jornadas: crearRepositorioDeJornadas(db.withTables<CierreDb>()),
      sucursalBloqueada: crearLecturaDeSucursalBloqueada(db.withTables<EmpresasDb>()),
      ...armarPiezasDeCajaEnTx(db),
      paraRevisar: crearLecturasParaRevisar(db),
      revisiones: crearRepositorioDeRevisiones(db),
      ticketsConComprobanteCargado: armarTicketsConComprobanteCargado(db),
      saldadoDeVentas: armarSaldadoDeVentas(db),
      ventasDeLaCompensacion: armarVentasDeLaCompensacion(db),
      notaDeCreditoPendiente: armarNotaDeCreditoPendiente(db),
      facturacionSinCobrar: facturacionSinCobrarEnTx(
        armarDerechosEnTx(db),
        crearRepositorioDeInterruptores(db.withTables<EmpresasDb>()),
        contexto,
      ),
      ...crearRepositoriosDeClientes(db),
      cuentas: crearRepositorioDeCuentas(db.withTables<VentasDb>()),
      cuentasMostradas: crearRepositorioDeCuentasMostradas(db.withTables<SalonDb>()),
      lineasDeConjunto: crearRepositorioDeLineasDeConjunto(db.withTables<VentasDb>()),
      servicios: crearRepositorioDeServicios(db.withTables<VentasDb>()),
      hayServicioAbierto: hayServicioPorCerrar(
        crearRepositorioDeServicios(db.withTables<VentasDb>()),
      ),
      tickets: crearRepositorioDeTickets(db.withTables<VentasDb>()),
      bloquearTicketDeLaCobranza: (empresa, cobranza) =>
        crearRepositorioDeTickets(db.withTables<VentasDb>()).bloquearTicketDeLaCobranza(
          empresa,
          cobranza,
        ),
      ticketAnuladoDeLaCobranza: (empresa, cobranza) =>
        crearRepositorioDeTickets(db.withTables<VentasDb>()).ticketAnuladoDeLaCobranza(
          empresa,
          cobranza,
        ),
      documentos: crearRepositorioDeDocumentos(db.withTables<VentasDb>()),
      lecturasDeVentas: crearRepositorioDeLecturas(db.withTables<VentasDb>()),
      ticketsParaCuentas: crearLecturaDeTicketsParaCuentas(db.withTables<VentasDb>()),
      personas: crearRepositorioDePersonas(db.withTables<IdentidadDb>()),
      membresias: crearRepositorioDeMembresias(db.withTables<IdentidadDb>()),
      asignaciones: crearRepositorioDeAsignaciones(db.withTables<IdentidadDb>()),
      invitaciones: crearRepositorioDeInvitaciones(db.withTables<IdentidadDb>()),
      traspasos: crearRepositorioDeTraspasos(db.withTables<IdentidadDb>()),
      roles: crearRepositorioDeRoles(db.withTables<IdentidadDb>()),
      trabajos: crearTrabajosDePostgres(db.withTables<TrabajosDb>()),
      auditoria: crearAuditoriaDePostgres(db.withTables<AuditoriaDb>()),
      constancias: crearConstanciaSinRepetirDePostgres(db.withTables<AuditoriaDb>()),
      cola: crearColaDePostgres(db.withTables<ColaDb>()),
      auditoriaDePlataforma: crearAuditoriaDePlataformaDePostgres(
        db.withTables<AuditoriaDePlataformaDb>(),
        contexto,
      ),
      idempotencia: crearIdempotenciaDePostgres(db.withTables<IdempotenciaDb>(), contexto),
      autorizacionDePlataforma: crearAutorizacionDePlataformaDePostgres(
        db.withTables<AutorizacionDePlataformaDb>(),
      ),
      admins: crearAdminsDePostgres(db.withTables<AdminsDb>()),
      referenciasDeError: crearReferenciasDeErrorDePostgres(db.withTables<ReferenciasDeErrorDb>()),
      autorizacion,
      niveles: crearNivelesDeControlDePostgres<string>(db.withTables<NivelesDeControlDb>()),
      sesion: crearLecturasDeSesionDePostgres(db.withTables<SesionDb>()),
      productos: crearRepositorioDeProductos(db.withTables<CatalogoDb>()),
      conjuntos: crearRepositorioDeConjuntos(db.withTables<CatalogoDb>()),
      opciones: crearRepositorioDeOpciones(db.withTables<CatalogoDb>()),
      precios: crearRepositorioDePrecios(db.withTables<CatalogoDb>()),
      presentacionesDeProducto: crearRepositorioDePresentaciones(db.withTables<CatalogoDb>()),
      cartasPublicas: crearRepositorioDeCartas(db.withTables<CatalogoDb>()),
      cuentasDeImagen: crearRepositorioDeCuentasDeImagen(db.withTables<CatalogoDb>()),
      disponibilidadDeProductos: crearRepositorioDeDisponibilidad(db.withTables<CatalogoDb>()),
      conjuntosEnLaCarta: crearRepositorioDeConjuntoEnLaCarta(db.withTables<CatalogoDb>()),
      familias: crearRepositorioDeFamilias(db.withTables<CatalogoDb>()),
      fichasDeOpcion: crearRepositorioDeFichasDeOpcion(db.withTables<CatalogoDb>()),
      seccionesDeCarta: crearRepositorioDeSecciones(db.withTables<CatalogoDb>()),
      clasificacion: crearRepositorioDeClasificacion(db.withTables<CatalogoDb>()),
      codigos: crearRepositorioDeCodigos(db.withTables<CatalogoDb>()),
      unidades: crearRepositorioDeUnidades(db.withTables<CatalogoDb>()),
      lectorDeCarta: crearLectorDeCarta(db.withTables<CatalogoDb>()),
    });
  return crearTransacciones<TxDePrueba>({
    urls: {
      OPERATIVO: base.app,
      GRUPO: base.grupo,
      PLATAFORMA: base.plataforma,
      TRABAJOS: base.trabajos,
    },
    armar: (db, contexto) =>
      armarTx(db, contexto, crearAutorizacionDePostgres(db.withTables<AutorizacionDb>())),
    // Como la composición real: en lectura se resuelven una vez los permisos; al escribir, nunca.
    armarDeLectura: (db, contexto) =>
      armarTx(db, contexto, crearAutorizacionDeLecturaDePostgres(db.withTables<AutorizacionDb>())),
    maximoDeConexiones,
    ...(plazoParaConseguirConexionEnMs === undefined ? {} : { plazoParaConseguirConexionEnMs }),
    clave: base.clave,
  });
}

/**
 * Quita `acciones` del actor que arma el adaptador, para las pruebas que PRUEBAN UNA MATRIZ DISTINTA de la real (un rol al que la prueba le
 * da o le saca una acción por las reglas): sin el conjunto, el guard decide por la matriz que la prueba le pasa (H4b T3, DEC-0955). Es el
 * camino de respaldo por matriz (DEC-0955), solo para fakes y pruebas; lo que se prueba con el conjunto real va por `crearEntornoDePrueba` a secas.
 */
export function sinAcciones<D extends Readonly<{ acciones?: readonly string[] }>>(
  datos: D,
): Omit<D, "acciones"> {
  return Object.fromEntries(
    Object.entries(datos).filter(([clave]) => clave !== "acciones"),
  ) as Omit<D, "acciones">;
}

export function sinConjuntoDeAcciones<T extends Readonly<{ autorizacion: CargaDeAutorizacion }>>(
  tx: T,
): T {
  return {
    ...tx,
    autorizacion: {
      ...tx.autorizacion,
      delActor: async (contexto: Parameters<CargaDeAutorizacion["delActor"]>[0]) =>
        sinAcciones(await tx.autorizacion.delActor(contexto)),
    },
  };
}

const AHORA = new Date("2026-10-11T12:00:00Z");

/**
 * Por defecto actúa el ADMIN sembrado en toda base de prueba (`admins-de-prueba.ts`): sin un actor
 * firmado la plataforma no ve ni escribe nada. Para otro actor, se pasa el suyo (`ActorDePlataforma`).
 */
export const comoPlataforma = (
  actor: ActorDePlataforma = { tipo: "ADMIN", id: ADMIN_DE_PRUEBA },
): Contexto => ({
  tipo: "PLATAFORMA",
  actor,
  ahora: AHORA,
});

/**
 * Por defecto entra por la marca principal (`MARCA_PRINCIPAL_DE_PRUEBA`): ese valor por defecto es SOLO
 * de las pruebas. Para probar otra puerta se pasa su marca; `null` es el sistema (sin puerta).
 */
export const comoEmpresa = (
  empresa: EmpresaId,
  persona: PersonaId | null = null,
  marca: MarcaComercialId | null = MARCA_PRINCIPAL_DE_PRUEBA,
): ContextoOperativo => ({
  tipo: "OPERATIVO",
  empresaId: empresa,
  personaId: persona,
  marcaDeEntrada: marca,
  ahora: AHORA,
});

export const comoGrupo = (tenant: TenantId, persona: PersonaId): Contexto => ({
  tipo: "GRUPO",
  tenantId: tenant,
  personaId: persona,
  ahora: AHORA,
});

export const comoTrabajos = (): Contexto => ({ tipo: "TRABAJOS", ahora: AHORA });

/**
 * Quien llega con un enlace de invitación: sin empresa ni persona, solo el hash del token (y el usuario que ya
 * ingresó, si lo hay: por defecto, ninguno).
 */
export const comoInvitacion = (
  tokenHash: string,
  usuarioAuth: UsuarioAuthId | null = null,
): Contexto => ({
  tipo: "INVITACION",
  tokenHash,
  usuarioAuth,
  ahora: AHORA,
});

/** Quien ya ingresó y todavía no eligió empresa: solo lee lo suyo (claim firmado `s`). */
export const comoSesion = (usuarioAuth: UsuarioAuthId): ContextoDeSesion => ({
  tipo: "SESION",
  usuarioAuth,
  ahora: AHORA,
});

/** El `ahora` de las pruebas (el mismo de todos los contextos de este archivo). */
export const AHORA_DE_PRUEBA = AHORA;

/**
 * Los valores únicos de las pruebas (CUIT, nombres…) vienen del generador común, `unicos.ts`: la unicidad es determinista por construcción (un puesto por archivo de
 * pruebas en la corrida), no probable. Se re-exportan acá porque este archivo es donde los buscan las pruebas.
 */
import { cuitUnico, nombreUnico } from "./unicos";
import { correoUnico } from "./unicos";
export { cuitUnico, nombreUnico };

export type EmpresaDePrueba = Readonly<{ tenant: TenantId; empresa: EmpresaId; cuit: Cuit }>;

/** Crea un tenant y una empresa ACTIVA con una sucursal, como lo haría el alta de plataforma. */
export async function crearEmpresaActiva(
  entorno: TransaccionesDePostgres<TxDePrueba>,
  opciones: { tenant?: TenantId; nombreDeSucursal?: string } = {},
): Promise<EmpresaDePrueba> {
  const resultado = await entorno.ejecutar(
    // El armado de datos no prueba aislamiento transaccional: no necesita SERIALIZABLE.
    { contexto: comoPlataforma(), aislamiento: "read committed" },
    async ({ tenants, empresas, db }) => {
      const tenant = opciones.tenant ?? (await tenants.crear(nombreUnico("tenant"))).id;
      const cuit = cuitUnico();
      const creada = await empresas.crear({
        tenantId: tenant,
        cuit,
        razonSocial: nombreUnico("empresa"),
      });
      await sql`insert into sucursal (empresa_id, nombre)
                values (${creada.id}, ${opciones.nombreDeSucursal ?? "Casa central"})`.execute(db);
      const activa = await empresas.cambiarEstado(creada.id, creada.version, {
        estado: "ACTIVE",
        motivoEstado: null,
      });
      if (!activa.ok) throw new Error("no se pudo activar la empresa de prueba");
      return { ok: true as const, valor: { tenant, empresa: creada.id, cuit } };
    },
  );
  if (!resultado.ok)
    throw new Error(`no se pudo crear la empresa de prueba: ${JSON.stringify(resultado.error)}`);
  return resultado.valor;
}

/** Crea una empresa que sigue en alta (PROVISIONING): existe, pero todavía no opera. */
export async function crearEmpresaEnAlta(
  entorno: TransaccionesDePostgres<TxDePrueba>,
  opciones: { tenant?: TenantId } = {},
): Promise<EmpresaDePrueba> {
  const resultado = await entorno.ejecutar(
    { contexto: comoPlataforma(), aislamiento: "read committed" },
    async ({ tenants, empresas }) => {
      const tenant = opciones.tenant ?? (await tenants.crear(nombreUnico("tenant"))).id;
      const cuit = cuitUnico();
      const creada = await empresas.crear({
        tenantId: tenant,
        cuit,
        razonSocial: nombreUnico("empresa"),
      });
      return { ok: true as const, valor: { tenant, empresa: creada.id, cuit } };
    },
  );
  if (!resultado.ok)
    throw new Error(`no se pudo crear la empresa en alta: ${JSON.stringify(resultado.error)}`);
  return resultado.valor;
}

/** Crea una persona y la hace propietaria del tenant. */
export async function crearPropietario(
  entorno: TransaccionesDePostgres<TxDePrueba>,
  tenant: TenantId,
  opciones: { activo?: boolean } = {},
): Promise<PersonaId> {
  const resultado = await entorno.ejecutar(
    { contexto: comoPlataforma(), aislamiento: "read committed" },
    async ({ db }) => {
      const { rows } = await sql<{ id: string }>`
      insert into persona (email) values (${correoUnico("")})
      returning id`.execute(db);
      const id = rows[0]?.id;
      if (id === undefined) throw new Error("no se creó la persona");
      await sql`insert into membresia_tenant (persona_id, tenant_id, rol, activo)
              values (${id}, ${tenant}, 'PROPIETARIO', ${opciones.activo ?? true})`.execute(db);
      return { ok: true as const, valor: personaId(id) };
    },
  );
  if (!resultado.ok) throw new Error("no se pudo crear el propietario de prueba");
  return resultado.valor;
}

/**
 * Una base descartable propia, para pruebas que cambian la instalación o el esquema. Si se migra,
 * se le instala la clave de contexto de la corrida (así `crearEntornoDePrueba` funciona), salvo con
 * `sinClave: true` (falla cerrada: la base no tiene ninguna clave).
 */
export async function crearBaseAparte(
  base: BaseDePruebas,
  opciones: {
    migrar?: boolean;
    sinClave?: boolean;
    sinMarcaDePrueba?: boolean;
    /** `false`: la base queda con la semilla de las migraciones tal cual, sin la sincronización de plantillas (lo que deja correr el ejecutor sin pedirla). Por defecto sincroniza, como el ejecutor real. */
    sincronizarPlantillas?: boolean;
  } = {},
): Promise<{ base: BaseDePruebas; destruir: () => Promise<void> }> {
  const nombre = `pedernal_it_${randomBytes(8).toString("hex")}`;
  const admin = new pg.Client({ connectionString: base.admin });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${nombre} ${OPCIONES_DE_BASE}`);
  await fijarLaZonaDeLaBase(admin, nombre);
  const conBase = (url: string) => {
    const u = new URL(url);
    u.pathname = `/${nombre}`;
    return u.toString();
  };
  const propia: BaseDePruebas = {
    admin: base.admin,
    dueno: conBase(base.dueno),
    app: conBase(base.app),
    grupo: conBase(base.grupo),
    trabajos: conBase(base.trabajos),
    plataforma: conBase(base.plataforma),
    autenticacion: conBase(base.autenticacion),
    publico: conBase(base.publico),
    captacion: conBase(base.captacion),
    clave: base.clave,
  };
  if (opciones.migrar !== false) {
    await aplicarMigraciones(propia.dueno, join(import.meta.dirname, "../../migraciones"), {
      sincronizarPlantillas: opciones.sincronizarPlantillas !== false,
    });
    if (opciones.sinClave !== true) await instalarClaveDeContexto(propia.dueno, base.clave);
    await sembrarAdminsDePrueba(propia.dueno);
    // Con `sinMarcaDePrueba` la base queda como la deja la migración 0007 (para probarla tal cual).
    if (opciones.sinMarcaDePrueba !== true) await sembrarMarcaPrincipalDePrueba(propia.dueno);
  }
  return {
    base: propia,
    destruir: async () => {
      await admin.query(`DROP DATABASE ${nombre} WITH (FORCE)`);
      await admin.end();
    },
  };
}

/**
 * La base de UN archivo de pruebas (se destruye al terminar el archivo). Previene: un `truncate` toma el bloqueo exclusivo de la tabla (y de las que la referencian) ANTES de que
 * el disparador o el privilegio lo rechacen, así que en la base compartida espera a lo que otros archivos, en paralelo, tengan abierto (o cae en un deadlock) y, bajo carga, la
 * prueba no ve el rechazo esperado; además frena a esos archivos. Se usa en el archivo que intenta vaciar tablas: `const base = await baseDeEsteArchivo(inject("baseDePruebas"))`.
 */
export async function baseDeEsteArchivo(
  compartida: BaseDePruebas | null,
): Promise<BaseDePruebas | null> {
  if (compartida === null) return null;
  const aparte = await crearBaseAparte(compartida);
  afterAll(async () => {
    await aparte.destruir();
  });
  return aparte.base;
}

/** Punto de encuentro: todos esperan hasta que llegaron `participantes`. */
export function crearBarrera(participantes: number): () => Promise<void> {
  let llegaron = 0;
  let liberar: () => void = () => undefined;
  const abierta = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  return async () => {
    llegaron += 1;
    if (llegaron >= participantes) liberar();
    await abierta;
  };
}
