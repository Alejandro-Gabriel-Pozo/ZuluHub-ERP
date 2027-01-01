import type { RepositorioDeFacturasDeRetencion } from "../persistencia/repositorio-de-facturas-de-retencion";
import type { RepositorioDeSenasFacturadas } from "../persistencia/repositorio-de-senas";
import type { RepositorioDeFacturacionDeEstadia } from "../persistencia/repositorio-de-facturacion";
import type { RepositorioDeFacturaT } from "../persistencia/repositorio-de-factura-t";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { RepositorioDeProductos } from "../../catalogo/publico";
import type { TxDeClientes } from "../../clientes/publico";
import type { LecturasDeComprobantes, LecturasDeFacturasParaCargar } from "../../fiscal/publico";
import type {
  RepositorioDeCuentasDeClientes,
  RepositorioDeFacturasCargadas,
} from "../../cuenta_corriente/publico";
import type { LecturaDeDerechosDeUso } from "../../../puertos/derechos-de-uso";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { Transacciones } from "../../../puertos/transacciones";
import type { datosDeJornada, LecturaDeEstados } from "../../empresas/publico";
import type { RepositorioDeBloqueos } from "../persistencia/repositorio-de-bloqueos";
import type { RepositorioDeArmados } from "../persistencia/repositorio-de-armados";
import type { RepositorioDeReservas } from "../persistencia/repositorio-de-reservas";
import type { RepositorioDeEstadias } from "../persistencia/repositorio-de-estadias";
import type { RepositorioDeCuenta } from "../persistencia/repositorio-de-cuenta";
import type { RepositorioDeCobros } from "../persistencia/repositorio-de-cobros";
import type { RepositorioDePoliticas } from "../persistencia/repositorio-de-politicas";
import type { RepositorioDePendientesDeFacturar } from "../persistencia/repositorio-de-pendientes-de-facturar";
import type { LecturaDeIngresos } from "./puertos-de-cobro";
import type { RepositorioDePrecio } from "../persistencia/repositorio-de-precio";
import type { TiposPorSucursal, TxDeTarifas } from "../../tarifas/publico";
import type { RepositorioDeDisponibilidad } from "../persistencia/repositorio-de-disponibilidad";
import type { RepositorioDeHabitaciones } from "../persistencia/repositorio-de-habitaciones";
import type { RepositorioDeTiposDeHabitacion } from "../persistencia/repositorio-de-tipos";
import type { RepositorioDeTiposDeEmpresa } from "../persistencia/repositorio-de-tipos-de-empresa";

/**
 * Lo que recibe el trabajo de una transacción de Reservas (ADR-004, G5): los repositorios de los tipos de habitación, de las habitaciones, de los bloqueos y de las estadías, la lectura de estados (la empresa opera),
 * la auditoría y la autorización. La composición lo arma a partir de la conexión de la transacción; los casos de uso solo ven estas interfaces.
 */
export type TxDeReservas = LecturaDeEstados &
  Readonly<{
    tiposDeHabitacion: RepositorioDeTiposDeHabitacion;
    tiposDeEmpresa: RepositorioDeTiposDeEmpresa;
    habitaciones: RepositorioDeHabitaciones;
    bloqueos: RepositorioDeBloqueos;
    estadias: RepositorioDeEstadias;
    armados: RepositorioDeArmados;
    reservas: RepositorioDeReservas;
    disponibilidad: RepositorioDeDisponibilidad;
    renglonesPactados: RepositorioDePrecio;
    cuentasDeEstadia: RepositorioDeCuenta;
    cobrosDeEstadia: RepositorioDeCobros;
    politicasDeCancelacion: RepositorioDePoliticas;
    /** Los ingresos de dinero de Caja: de ahí sale el importe de cada cobro. */
    movimientosDeDinero: LecturaDeIngresos;
    /** Qué cargos están en qué factura (0301): lo usa quien factura una estadía. */
    facturacionDeEstadia: RepositorioDeFacturacionDeEstadia;
    /** El prefiltro de «Pendientes de facturar». */
    pendientesDeFacturar: RepositorioDePendientesDeFacturar;
    facturasT: RepositorioDeFacturaT;
    senasFacturadas: RepositorioDeSenasFacturadas;
    /** Fiscal, de solo lectura: lo que cada factura de la estadía dejó a cuenta corriente y lo que sus notas de crédito le sacaron (lo usa la salida). */
    lecturasDeFacturasParaCargar: Pick<LecturasDeFacturasParaCargar, "deLaFactura">;
    lecturas: Pick<LecturasDeComprobantes, "paraVigencia" | "notasQueCitanA">;
    /** Cuenta corriente, de solo lectura: si una factura a cuenta va a sumar deuda (`facturaSumaDeuda`). */
    facturasCargadas: Pick<RepositorioDeFacturasCargadas, "deLaFactura">;
    cuentasDeClientes: Pick<RepositorioDeCuentasDeClientes, "obtenerPorParte">;
    derechos: Pick<LecturaDeDerechosDeUso, "deLaEmpresa">;
    retencionesFacturadas: RepositorioDeFacturasDeRetencion;
    /** La lista de precios (módulo `tarifas`), para que el precio por tarifa lo calcule el servidor en la misma transacción (`cotizarEnTx`). */
    tarifas: TxDeTarifas["tarifas"];
    /** Lo implementa este módulo para `tarifas` (vincular sucursales). */
    tiposPorSucursal: TiposPorSucursal;
    /** El directorio de clientes, para la ficha del huésped al registrar la entrada (solo por su puerto de `clientes`). */
    partes: TxDeClientes["partes"];
    /** UN producto por id, para nombrar lo que ya figura en una estadía (DEC-RES-081): nunca el catálogo. */
    productos: Pick<RepositorioDeProductos, "obtener">;
    /** La zona y la hora de corte de la sucursal (puerto `datosDeJornada` de empresas). */
    sucursales: Parameters<typeof datosDeJornada>[0]["sucursales"];
    auditoria: Auditoria;
    /** Quién es el actor y qué módulos tiene la empresa, leído dentro de la transacción (sin caché). */
    autorizacion: CargaDeAutorizacion;
  }>;

export type DependenciasDeReservas = Readonly<{
  transacciones: Transacciones<TxDeReservas>;
  /** El catálogo y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
}>;
