import {
  crearLecturaDeLosCargosDeUnSaldante,
  type LecturaDeLosCargosDeUnSaldante,
} from "../modulos/saldos_de_partes/publico";
import {
  crearLecturaDeNumerosDeComprobantesCargados,
  type LecturaDeNumerosDeComprobantesCargados,
  type VentaSinEmisionDb,
} from "../modulos/venta_sin_emision/publico";
import type { Contexto } from "../contexto/contexto";
import { facturacionSinCobrarEnTx } from "./facturacion-sin-cobrar";
import { armarDerechosEnTx } from "./tx-de-caja";
import { armarFacturasEnCuentaEnTx } from "./facturas-en-cuenta";
import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import { armarAnonimizacionDePartesEnTx } from "./anonimizacion-de-partes";
import { crearRepositoriosDeCatalogo } from "../modulos/catalogo/publico";
import { crearRepositoriosDeAbonos } from "../modulos/abonos/publico";
import { crearRepositoriosDeAgencias } from "../modulos/agencias/publico";
import {
  crearRepositorioDeInterruptores,
  type EmpresasDb,
  type RepositorioDeInterruptores,
} from "../modulos/empresas/publico";
import {
  crearRepositorioDeMotivos,
  type MotivosDb,
  type RepositorioDeMotivos,
} from "../modulos/listas/publico";
import {
  crearRepositorioDeRoles,
  type IdentidadDb,
  type RepositorioDeRoles,
} from "../modulos/identidad/publico";
import { crearRepositoriosDeComandas } from "../modulos/comandas/publico";
import {
  crearRepositorioDePortales,
  type PortalDb,
  type RepositorioDePortales,
} from "../modulos/portal/publico";
import { crearRepositoriosDeSalon } from "../modulos/salon/publico";
import {
  crearRepositoriosDeClientes,
  type AnonimizacionDePartesEnTx,
} from "../modulos/clientes/publico";
import { crearRepositoriosDeCompras } from "../modulos/compras/publico";
import { crearLecturaDelTope, type LecturaDelTope, type TopesDb } from "../modulos/fiscal/publico";
import { crearRepositoriosDeVentaSinEmision } from "../modulos/venta_sin_emision/publico";
import { crearRepositoriosDePresupuestos } from "../modulos/presupuestos/publico";
import type { LecturaDelMembrete } from "../modulos/presupuestos/publico";
import { armarMembreteDePresupuesto } from "./membrete-de-presupuesto";
import { crearRepositoriosDeReservas } from "../modulos/reservas/publico";
import { crearRepositoriosDeTarifas, type TiposPorSucursal } from "../modulos/tarifas/publico";
import {
  armarPiezasDeFiscalParaVentaSinEmision,
  type PiezasDeFiscalParaVentaSinEmision,
} from "./venta-sin-emision-en-tx";
import { crearRepositoriosDeCuentaCorriente } from "../modulos/cuenta_corriente/publico";
import {
  crearLecturaDeHostsPropios,
  type HostsPropiosDb,
  type LecturaDeHostsPropios,
} from "../modulos/marcas/publico";
import {
  armarTicketsConComprobanteCargado,
  type TicketsConComprobanteCargado,
} from "./tickets-con-comprobante-cargado";
import { armarTxDeSaldos } from "./libro-de-saldos";
import { crearRepositoriosDeProduccion } from "../modulos/produccion/publico";
import { crearRepositoriosDeStock } from "../modulos/stock/publico";
import {
  crearLecturasParaRevisar,
  crearRepositorioDeRevisiones,
  type LecturasParaRevisar,
  type RepositorioDeRevisiones,
} from "../modulos/revision/publico";
import { crearRepositoriosDeVentas, type SaldadoDeVentas } from "../modulos/ventas/publico";
import { armarNotaDeCreditoPendiente } from "./facturacion-de-la-cobranza";
import { armarVentasDeLaCompensacion } from "./ventas-de-la-compensacion";
import type { VentasDeLaCompensacion } from "../modulos/cuenta_corriente/publico";
import {
  crearLecturaDeSaldado,
  crearLecturaDelHistorialDeUnCargo,
  type LecturaDeSaldado,
  type LecturaDelHistorialDeUnCargo,
  type SaldosDb,
} from "../modulos/saldos_de_partes/publico";
import { armarLecturasDeLaVentaSaldada, armarSaldadoDeVentas } from "./saldado-de-ventas";
import { armarFacturasDeLosTickets } from "./ventas-de-los-cobros";

/**
 * Lo de los módulos de negocio que lleva la `Tx` compuesta de la puerta de la aplicación (`TxDeApp`): los repositorios de catálogo (E2), ventas (E4)
 * stock (E5), producción (E6), comandas y salón (E7), clientes y compras (E9), cuenta corriente de clientes (CC-1) y reservas (PR-RES-1), todos sobre la MISMA conexión de la transacción (así el cierre de una cuenta, que cruza ventas, caja y stock, es una sola
 * transacción). Los nombres de los de stock llevan `DeStock` para no pisar a los de caja; `tipos-tx.test.ts` comprueba que la compuesta contiene la
 * `Tx` angosta de cada módulo. Vive en su archivo para que `conexiones.ts` no pase el tope de líneas; cada módulo nuevo suma el suyo acá.
 */
export type PiezasDeModulosEnTx = ReturnType<typeof crearRepositoriosDeCatalogo> &
  Readonly<{ interruptoresDeEmpresa: RepositorioDeInterruptores }> &
  Readonly<{ tiposPorSucursal: TiposPorSucursal }> &
  ReturnType<typeof crearRepositoriosDeVentas> &
  ReturnType<typeof crearRepositoriosDeStock> &
  ReturnType<typeof crearRepositoriosDeComandas> &
  ReturnType<typeof crearRepositoriosDeSalon> &
  ReturnType<typeof crearRepositoriosDeClientes> &
  ReturnType<typeof crearRepositoriosDeCompras> &
  ReturnType<typeof crearRepositoriosDeCuentaCorriente> &
  ReturnType<typeof crearRepositoriosDeProduccion> &
  ReturnType<typeof crearRepositoriosDeVentaSinEmision> &
  /** Reservas (PR-RES-1): los tipos de habitación y las habitaciones. */
  ReturnType<typeof crearRepositoriosDeReservas> &
  Readonly<{ facturasEnCuenta: ReturnType<typeof armarFacturasEnCuentaEnTx> }> &
  /** Las tarifas (T2 de Reservas, 0191): la lista de precios y sus partes. */
  ReturnType<typeof crearRepositoriosDeTarifas> &
  ReturnType<typeof crearRepositoriosDePresupuestos> &
  ReturnType<typeof crearRepositoriosDeAbonos> &
  ReturnType<typeof crearRepositoriosDeAgencias> &
  /** El membrete del PDF de un presupuesto (P4b): lee razón social, CUIT, domicilio, contacto y logo de donde vive cada uno. */
  Readonly<{ membreteDePresupuesto: LecturaDelMembrete }> &
  /** Lo que impide anonimizar una parte (saldo distinto de cero) y las copias que se vacían (`clientes`): sobre la misma conexión. */
  Readonly<{ anonimizacionDePartes: AnonimizacionDePartesEnTx }> &
  /** Los roles propios de la empresa (H4b T4): identidad los usa en sus casos de uso y consultas. */
  Readonly<{ roles: RepositorioDeRoles }> &
  /** El libro de saldos (L1: compras asienta el cargo de la factura en su transacción): sus repositorios; la auditoría ya la trae la `Tx` base. */
  Pick<ReturnType<typeof armarTxDeSaldos>, "asientos" | "imputaciones" | "saldos"> &
  /** El host activo propio de la empresa por superficie (dominio propio): solo lectura; la base deja ver únicamente lo activo de la empresa del contexto (0095). */
  Readonly<{ hostsPropios: LecturaDeHostsPropios }> &
  /** El portal de la vidriera de la empresa (0078): lo usan su caso de uso de guardar y su consulta, sobre la misma conexión (la cuenta de la imagen se anota en esa misma transacción). */
  Readonly<{ portales: RepositorioDePortales }> &
  /** La bandeja «Para revisar»: solo lectura sobre la auditoría. */
  Readonly<{ paraRevisar: LecturasParaRevisar; revisiones: RepositorioDeRevisiones }> &
  /** Los motivos de negocio de la empresa (0290). */
  Readonly<{ motivos: RepositorioDeMotivos }> &
  /** El tope de consumidor final sin identificar (0153; PR-VFCP-TOPE-CF): un dato global de la plataforma que fiscal solo LEE al emitir una factura sin identificar. */
  Readonly<{ topeDeConsumidorFinal: LecturaDelTope }> &
  /** Qué tickets tienen un cobro vinculado a un comprobante de venta cargado vigente (CVC-4a): «Pendientes de facturar» de ventas los descarta. */
  Readonly<{ ticketsConComprobanteCargado: TicketsConComprobanteCargado }> &
  /** Con qué se saldó cada venta a cuenta (ventas lo usa para facturar y para mostrar el estado). */
  Readonly<{ saldadoDeVentas: SaldadoDeVentas }> &
  /** Qué cubrió un cargo (con lo deshecho): el detalle de una factura a cuenta. */
  Readonly<{ historialDeCargos: LecturaDelHistorialDeUnCargo }> &
  /** Para las referencias de la cuenta y del cierre: a qué cargos fue cada pago y el número de los comprobantes cargados. */
  Readonly<{
    cargosDeSaldantes: LecturaDeLosCargosDeUnSaldante;
    numerosDeComprobantesCargados: LecturaDeNumerosDeComprobantesCargados;
  }> &
  /** Cuánto queda de cada cargo: el folio de una estadía. */
  Readonly<{ saldadoDeCargos: LecturaDeSaldado }> &
  /** Qué ventas a cuenta todavía no tienen factura autorizada: compensar las frena. */
  Readonly<{ ventasDeLaCompensacion: VentasDeLaCompensacion }> &
  Readonly<{ notaDeCreditoPendiente: ReturnType<typeof armarNotaDeCreditoPendiente> }> &
  /** Para la planilla de cobros de la caja del día: los tickets y las facturas que identifican cada cobro. */
  Readonly<{ facturasDeLosTickets: ReturnType<typeof armarFacturasDeLosTickets> }> &
  /** La perilla `facturar_antes_de_cobrar` para el control del cierre del día (DEC-1243), que no recibe el contexto. */
  Readonly<{ facturacionSinCobrar: ReturnType<typeof facturacionSinCobrarEnTx> }> &
  /** Lo que «Comprobantes de venta cargados» lee de fiscal (CVC-2b y 2c): los puntos del sistema ACTIVOS (DEC-CVC-014), las letras del emisor en una fecha y el tope de consumidor final. */
  PiezasDeFiscalParaVentaSinEmision;

export function armarPiezasDeModulosEnTx(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
  contexto: Contexto,
): PiezasDeModulosEnTx {
  const catalogo = crearRepositoriosDeCatalogo(db);
  return {
    ...catalogo,
    interruptoresDeEmpresa: crearRepositorioDeInterruptores(db.withTables<EmpresasDb>()),
    roles: crearRepositorioDeRoles(db.withTables<IdentidadDb>()),
    ...crearRepositoriosDeVentas(db),
    ...crearRepositoriosDeStock(db),
    ...crearRepositoriosDeComandas(db),
    ...crearRepositoriosDeSalon(db),
    ...crearRepositoriosDeClientes(db),
    ...crearRepositoriosDeCompras(db),
    ...crearRepositoriosDeCuentaCorriente(db),
    ...crearRepositoriosDeProduccion(db),
    ...crearRepositoriosDeVentaSinEmision(db),
    ...crearRepositoriosDeReservas(db),
    facturasEnCuenta: armarFacturasEnCuentaEnTx(db),
    ...crearRepositoriosDeTarifas(db),
    // Puerto de `tarifas` implementado por `reservas` (solo al vincular sucursales).
    tiposPorSucursal: crearRepositoriosDeReservas(db).tiposDeHabitacion,
    ...crearRepositoriosDePresupuestos(db),
    ...crearRepositoriosDeAbonos(db),
    ...crearRepositoriosDeAgencias(db),
    membreteDePresupuesto: armarMembreteDePresupuesto(db, catalogo),
    ...armarAnonimizacionDePartesEnTx(db, armarLecturasDeLaVentaSaldada(db)),
    ...piezasDelLibro(db),
    hostsPropios: crearLecturaDeHostsPropios(db.withTables<HostsPropiosDb>()),
    portales: crearRepositorioDePortales(db.withTables<PortalDb>()),
    paraRevisar: crearLecturasParaRevisar(db),
    revisiones: crearRepositorioDeRevisiones(db),
    motivos: crearRepositorioDeMotivos(db.withTables<MotivosDb>()),
    topeDeConsumidorFinal: crearLecturaDelTope(db.withTables<TopesDb>()),
    ...armarPiezasDeFiscalParaVentaSinEmision(db),
    ticketsConComprobanteCargado: armarTicketsConComprobanteCargado(db),
    saldadoDeVentas: armarSaldadoDeVentas(db),
    historialDeCargos: crearLecturaDelHistorialDeUnCargo(db.withTables<SaldosDb>()),
    cargosDeSaldantes: crearLecturaDeLosCargosDeUnSaldante(db.withTables<SaldosDb>()),
    numerosDeComprobantesCargados: crearLecturaDeNumerosDeComprobantesCargados(
      db.withTables<VentaSinEmisionDb>(),
    ),
    saldadoDeCargos: crearLecturaDeSaldado(db.withTables<SaldosDb>()),
    ventasDeLaCompensacion: armarVentasDeLaCompensacion(db),
    notaDeCreditoPendiente: armarNotaDeCreditoPendiente(db),
    facturasDeLosTickets: armarFacturasDeLosTickets(db),
    facturacionSinCobrar: facturacionSinCobrarEnTx(
      armarDerechosEnTx(db),
      crearRepositorioDeInterruptores(db.withTables<EmpresasDb>()),
      contexto,
    ),
  };
}

function piezasDelLibro(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): Pick<ReturnType<typeof armarTxDeSaldos>, "asientos" | "imputaciones" | "saldos"> {
  const { asientos, imputaciones, saldos } = armarTxDeSaldos(db);
  return { asientos, imputaciones, saldos };
}
