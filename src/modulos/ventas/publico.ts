/**
 * Entrada pública del módulo de ventas (ADR-001; E4 fase A: la cuenta y el ticket interno sin cobro): los demás módulos solo importan de acá.
 */
export { DECLARACIONES as DECLARACIONES_DE_VENTAS } from "./casos-de-uso/declaraciones";
export {
  DECLARACIONES_DE_CONSULTAS as DECLARACIONES_DE_CONSULTAS_DE_VENTAS,
  DECLARACIONES_DE_PLATOS_COMPARTIDOS_ANULADOS,
  DECLARACIONES_DE_STOCK_NO_DESCONTADO,
} from "./consultas/declaraciones";
export { crearCasosDeUsoDeVentas, type CasosDeUsoDeVentas } from "./casos-de-uso/casos-de-uso";
export { crearConsultasDeVentas, type ConsultasDeVentas } from "./consultas/consultas";
export {
  crearConsultaDePlatosCompartidosAnulados,
  type PlatoCompartidoAnulado,
} from "./consultas/platos-compartidos-anulados";
export {
  crearConsultaDeStockNoDescontado,
  type LecturaDeStockNoDescontado,
} from "./consultas/stock-no-descontado";
export {
  crearTicketACobrar,
  type ErrorDeTicketACobrar,
  type TicketACobrar,
} from "./consultas/ticket-a-cobrar";
export type { VentaDeLaCuenta } from "./consultas/venta-de-la-cuenta";
export {
  renglonesDeTicketsCargadosEnTx,
  type ErrorDeRenglonesDeHabitacion,
  type TicketCargadoParaFacturar,
  type TxDeRenglonesDeHabitacion,
} from "./casos-de-uso/renglones-cargados-a-habitacion";
export type { DependenciasDeVentas, TxDeVentas } from "./casos-de-uso/contrato";
export type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./consultas/contrato";
export type { ErrorDeVentas } from "./casos-de-uso/errores";
export {
  abrirCuentaEnTx,
  type EntradaDeAbrirCuenta,
  type SalidaDeAbrirCuenta,
} from "./casos-de-uso/abrir-cuenta";
export type { EntradaDeAbrirServicio, SalidaDeAbrirServicio } from "./casos-de-uso/abrir-servicio";
export {
  crearConsultasDeServicio,
  DECLARACIONES_DE_CONSULTAS_DE_SERVICIO,
  MAXIMO_POR_PAGINA_DE_SERVICIOS,
  SERVICIOS_POR_PAGINA,
  type DetalleDelServicio,
  type ErrorDeConsultaDeServicio,
  type PaginaDeServicios,
  type ServicioAbierto,
  type ServicioDeLaLista,
  type TicketDelDetalle,
} from "./consultas/servicios";
export type {
  CursorDeServicios,
  CursorDeTicketsDelServicio,
} from "./persistencia/repositorio-de-servicios";
export type {
  EntradaDeCerrarServicio,
  SalidaDeCerrarServicio,
} from "./casos-de-uso/cerrar-servicio";
export {
  agregarLineaEnTx,
  type EntradaDeAgregarLinea,
  type SalidaDeAgregarLinea,
} from "./casos-de-uso/agregar-linea";
// E8: la línea de un combo (promoción), para el salón; y sus sellos, para la comanda.
export {
  agregarLineaDeConjuntoEnTx,
  type EntradaDeAgregarLineaDeConjunto,
} from "./casos-de-uso/agregar-linea-de-conjunto";
export {
  agregarLineaConPeriodoEnTx,
  type EntradaDeAgregarLineaConPeriodo,
} from "./casos-de-uso/agregar-linea-con-periodo";
export {
  anularLineaEnTx,
  type EntradaDeAnularLinea,
  type SalidaDeAnularLinea,
} from "./casos-de-uso/anular-linea";
export {
  anularCuentaEnTx,
  type EntradaDeAnularCuenta,
  type SalidaDeAnularCuenta,
} from "./casos-de-uso/anular-cuenta";
export {
  cerrarCuentaEnTx,
  type EntradaDeCerrarCuenta,
  type SalidaDeCerrarCuenta,
} from "./casos-de-uso/cerrar-cuenta";
export type { EntradaDeAnularTicket, SalidaDeAnularTicket } from "./casos-de-uso/anular-ticket";
export type {
  EntradaDeEmitirComprobanteDeTicket,
  SalidaDeEmitirComprobanteDeTicket,
} from "./casos-de-uso/emitir-comprobante-de-ticket";
export type {
  EntradaDeFacturaDeTicket,
  ErrorDelFacturador,
  FacturadorDeTickets,
  ReceptorDeFactura,
  RenglonDeFactura,
  SalidaDeFactura,
  VigenciaDeFactura,
} from "./casos-de-uso/puertos-de-facturacion";
export type {
  EntradaDeReversionDeStock,
  EntradaDeSalidaDeStock,
  ErrorDelStock,
  ExistenciaNegativaSinConfirmar,
  SalidaDeReversionDeStock,
  SalidaDeStockDeVenta,
  StockDeVentas,
} from "./casos-de-uso/puertos-de-stock";
export type { RenglonDeSalidaDeStock } from "./dominio/stock-de-la-venta";
export {
  comprobanteIdDeLaFactura,
  documentoIdDeLaFactura,
  origenDeLaFactura,
} from "./dominio/factura-de-ticket";
export { documentosQueCuentan } from "./dominio/documentos-que-cuentan";
export {
  REINTENTOS_AL_COBRAR,
  type EntradaDeCobrar,
  type SalidaDeCobrar,
  type CobroHecho,
} from "./casos-de-uso/cobrar";
export { cerrarYCobrarEnTx, type EntradaDeCerrarYCobrar } from "./casos-de-uso/cerrar-y-cobrar";
export {
  copiarLineaEnTx,
  type EntradaDeCopiarLinea,
  type SalidaDeCopiarLinea,
} from "./casos-de-uso/copiar-linea";
export {
  reanclarCuentaEnTx,
  type EntradaDeReanclarCuenta,
  type SalidaDeReanclarCuenta,
} from "./casos-de-uso/reanclar";
export {
  bloquearCuentas,
  cuentaAbiertaPorAncla,
  cuentaPorId,
  cuentasAbiertasConElProducto,
  cuentasAbiertasPorAncla,
  lineaPorId,
  lineasDeCuenta,
  type CuentaAbiertaDeAncla,
} from "./casos-de-uso/lecturas-de-cuenta";
export { idDerivado } from "./dominio/id-derivado";
export { motivoDeAnulacion } from "./dominio/motivo";
export {
  calcularVuelto,
  type EntradaDeVuelto,
  type PagoParaVuelto,
  type Vuelto,
} from "../../primitivas/dinero/vuelto";
export { papelDelTicket, type ErrorDelPapelDelTicket } from "./casos-de-uso/papel-del-ticket";
export { calcularLasLineas } from "./casos-de-uso/calculo";
export { descontarLoPerdidoEnTx } from "./casos-de-uso/perdida-de-lo-anulado";
export type { MesaDeLaCuenta, MesaDelTicket } from "./casos-de-uso/puertos-de-mesa";
export { quedaOtraParteEnPie } from "./casos-de-uso/platos-compartidos";
export type { StockDeVentas as StockParaPerdidas } from "./casos-de-uso/puertos-de-stock";
export { anclaValida, type Ancla } from "./dominio/ancla";
export { esUuid, ticketId } from "./dominio/identificadores";
export type { Cuenta, Linea, OpcionDeLinea, ModoDeCopia } from "./persistencia/modelo-de-cuentas";
export type {
  EntradaDeVenderACuenta,
  EntradaDeVenderALaHabitacion,
} from "./casos-de-uso/vender-a-cuenta";
export type {
  CuentaDeEstadiaDeVentas,
  ErrorDelCargoALaHabitacion,
  HabitacionDelTicket,
} from "./casos-de-uso/puertos-de-habitacion";
export type {
  EntradaDeVenderYCobrar,
  SalidaDeVenderYCobrar,
  LineaDeLaVenta,
} from "./casos-de-uso/vender-y-cobrar";
export { facturarAntesDeCobrarEncendida } from "./casos-de-uso/facturar-antes-de-cobrar";
export { aporteDeVentas, type TxDeAporteDeVentas } from "./aporte-al-cierre";
export { numeroDeCorreccion } from "./dominio/rotulo";
export { COLUMNAS_DE_VENTAS, type VentasDb } from "./persistencia/esquema";
export { ERRORES_DE_VENTAS_POR_RESTRICCION } from "./persistencia/restricciones";
export {
  crearRepositorioDeCuentas,
  type RepositorioDeCuentas,
} from "./persistencia/repositorio-de-cuentas";
export {
  crearRepositorioDeLineasDeConjunto,
  type LineaDeConjuntoSellada,
  type RepositorioDeLineasDeConjunto,
} from "./persistencia/repositorio-de-lineas-de-conjunto";
export {
  crearRepositorioDeServicios,
  type AltaDeServicio,
  type CuentaConAnclaAbierta,
  type RepositorioDeServicios,
  type Servicio,
} from "./persistencia/repositorio-de-servicios";
export {
  crearRepositorioDeDocumentos,
  type DocumentoDeTicket,
  type RepositorioDeDocumentos,
} from "./persistencia/repositorio-de-documentos";
export {
  crearRepositorioDeTickets,
  type RepositorioDeTickets,
} from "./persistencia/repositorio-de-tickets";
export {
  crearRepositorioDeLecturas,
  type LecturasDeVentas,
} from "./persistencia/repositorio-de-lecturas";
export {
  crearRepositoriosDeVentas,
  hayServicioPorCerrar,
  type RepositoriosDeVentas,
} from "./persistencia/repositorios-de-ventas";
export {
  crearLecturaDeTicketsParaCuentas,
  type LecturaDeTicketsParaCuentas,
  type TicketParaMostrar,
} from "./persistencia/lectura-de-tickets-para-cuentas";
export type {
  CargoACuenta,
  CuentaCorrienteDeVentas,
  EntradaDeCargoACuenta,
  ErrorDelCargoACuenta,
} from "./casos-de-uso/puertos-de-cuenta-corriente";
export { MOTIVO_DEL_SISTEMA, motivoEscritoDeAnulacion } from "./dominio/motivo";
export { sumaCargadaAHabitaciones } from "./consultas/cargado-a-habitaciones";
export {
  estaSaldado,
  saldadaSoloConNotaDeCredito,
  type SaldadoDelTicket,
  type SaldadoDeVentas,
} from "./casos-de-uso/saldado-del-ticket";
export { saldadosParaMostrar, type SaldadoParaMostrar } from "./consultas/saldados";
export { autorizacionDeCortesia, autorizacionDePrecioAbierto } from "./casos-de-uso/comun";
// Lo que no es una anulación de una persona: lo usa también «Para revisar».
export { MOTIVOS_QUE_NO_SON_ANULACION } from "./dominio/motivo";
export {
  crearLecturaDeTicketsParaCaja,
  type LecturaDeTicketsParaCaja,
  type TicketParaLaPlanillaDeCobros,
} from "./persistencia/lectura-para-caja";
export {
  venderConPrecioFijadoEnTx,
  type PedidoConPrecioFijado,
} from "./casos-de-uso/vender-con-precio-fijado";
export type { CuotasDeAbonoDeVentas } from "./casos-de-uso/puertos-de-abonos";
export { traducir as traducirErrorDeVentas } from "./casos-de-uso/comun";
