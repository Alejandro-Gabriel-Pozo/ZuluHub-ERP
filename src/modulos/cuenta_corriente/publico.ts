/**
 * La entrada al módulo `cuenta_corriente` (la cuenta corriente de clientes: la ficha de habilitación del cliente a deber, con su plazo y su límite). Entre
 * módulos se entra SOLO por acá. Usa el libro de saldos (`saldos_de_partes`) para leer lo que el cliente debe; el cargo de una venta a cuenta (CC-2) y la cobranza
 * (CC-3) los suman sus propios módulos o tramos. Los casos de uso autorizan con su propio guard (`cuenta_corriente.administrar`) y las consultas con `cuenta_corriente.ver`.
 */
export {
  PLAZO_MAXIMO_EN_DIAS,
  PLAZO_MINIMO_EN_DIAS,
  type EstadoDeCuenta,
} from "./dominio/condiciones";
export {
  crearRepositorioDeFacturasCargadas,
  type FacturaCargadaGuardada,
  type RepositorioDeFacturasCargadas,
} from "./persistencia/repositorio-de-facturas-cargadas";
export {
  cargarFacturaEnTx,
  exigirQuePuedaCargarse,
  repetirSiLaFacturaYaSeCargo,
  type EntradaDeCargarFactura,
  type ErrorAlCargarFactura,
  type FacturaCargada,
  type TxDeFacturaACuenta,
} from "./casos-de-uso/cargar-factura";
export {
  crearRepositorioDeComprobantesACuenta,
  type RepositorioDeComprobantesACuenta,
  type TicketSinFacturar,
} from "./persistencia/repositorio-de-comprobantes-a-cuenta";
export {
  cargarComprobanteACuentaEnTx,
  revertirCargoDeComprobanteEnTx,
  type ErrorAlCargarComprobanteACuenta,
  type ErrorAlRevertirElCargo,
  type TxDeComprobanteACuenta,
} from "./casos-de-uso/cargar-comprobante-cargado";
export { facturaSumaDeuda } from "./dominio/carga-de-facturas";
export { ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO } from "./dominio/cargo-de-comprobante-cargado";
export {
  CLASE_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  claveDelCargoDeFactura,
} from "./dominio/cargo-de-factura";
export {
  crearRepositorioDeNotasAplicadas,
  type MotivoSinEfecto,
  type NotaAplicadaGuardada,
  type RepositorioDeNotasAplicadas,
} from "./persistencia/repositorio-de-notas-aplicadas";
export {
  crearRepositorioDeCuentasDeClientes,
  type RepositorioDeCuentasDeClientes,
} from "./persistencia/repositorio-de-cuentas";
export {
  crearRepositoriosDeCuentaCorriente,
  type RepositoriosDeCuentaCorriente,
} from "./persistencia/repositorios-de-cuenta-corriente";
export { ERRORES_DE_CUENTA_CORRIENTE_POR_RESTRICCION } from "./persistencia/errores-por-restriccion";
export type { CuentaDelClienteDb } from "./persistencia/esquema";
export {
  aplicarNotaDeCreditoEnTx,
  repetirSiLaNotaYaSeAplico,
  type EntradaDeAplicarNotaDeCredito,
  type ErrorAlAplicarNotaDeCredito,
  type NotaAplicada,
  type TxDeNotaDeCredito,
} from "./casos-de-uso/aplicar-nota-de-credito";
export type { TxDeCuentaCorriente } from "./casos-de-uso/contrato";
export type { CuentaPublica } from "./casos-de-uso/cuenta-publica";
export {
  crearCasosDeUsoDeCuentaCorriente,
  type CasosDeUsoDeCuentaCorriente,
} from "./casos-de-uso/casos-de-uso";
export { disponibleDe, type DisponibleDeLaCuenta } from "./consultas/disponible";
export {
  crearConsultasDeCuentaCorriente,
  type ConsultasDeCuentaCorriente,
} from "./consultas/consultas";
export type { TxDeConsultasDeCuentaCorriente } from "./consultas/ver-cuenta";
export { DECLARACIONES as DECLARACIONES_DE_CUENTA_CORRIENTE } from "./casos-de-uso/declaraciones";
export { DECLARACIONES_DE_CONSULTAS as DECLARACIONES_DE_CONSULTAS_DE_CUENTA_CORRIENTE } from "./consultas/declaraciones";
export {
  anularCargoDeVentaEnTx,
  anularCobranzaDeVentaEnTx,
  cargarVentaEnTx,
  cobrarVentaEnTx,
  type CargoDeVentaRegistrado,
  type EntradaDelCargoDeVenta,
  type ErrorDelCargoDeVenta,
  type TxDeCargoDeVenta,
} from "./casos-de-uso/cargar-venta";
export { notasEnLaCuentaDelTicketEnTx } from "./casos-de-uso/notas-en-la-cuenta-del-ticket";
export {
  asignadoVigenteDelTicketEnTx,
  reabrirDeudaDelTicketEnTx,
} from "./casos-de-uso/reabrir-deuda-del-ticket";
export {
  COLUMNAS_DE_LA_EXPORTACION,
  FILAS_MAXIMAS_DE_LA_EXPORTACION,
  ORIGENES_DE_LA_EXPORTACION,
  TRAMOS_DE_ANTIGUEDAD,
  antiguedadEnDias,
  armarFilasDeLaExportacion,
  tramoDeAntiguedad,
  type ClienteParaExportar,
  type ColumnaDeLaExportacion,
  type FilaDeExportacion,
  type MedioDeCobranza,
  type MovimientoParaExportar,
  type OrigenDeLaExportacion,
  type TramoDeAntiguedad,
} from "./dominio/exportacion";
export type { ApoyoDeLaExportacion } from "./casos-de-uso/puertos-de-exportacion";
export type {
  ErrorAlExportarCuentaCorriente,
  SalidaDeExportarCuentaCorriente,
} from "./casos-de-uso/exportar-cuenta-corriente";
export {
  ORDENES_DE_LA_LISTA,
  type ClienteConCuenta,
  type EntradaDeListarClientesConCuenta,
  type ErrorAlListarClientesConCuenta,
  type ListaDeClientesConCuenta,
  type OrdenDeLaLista,
} from "./consultas/listar-clientes-con-cuenta";
export type {
  ClienteParaElegirAlVender,
  ErrorAlListarClientesParaVender,
} from "./consultas/listar-clientes-para-vender";
export type {
  ClienteSinCuenta,
  ErrorAlListarClientesSinCuenta,
} from "./consultas/listar-clientes-sin-cuenta";
export type {
  CargoPendienteDelEstadoDeCuenta,
  DependenciasDeEstadoDeCuenta,
  EntradaDeVerEstadoDeCuenta,
  ErrorAlVerEstadoDeCuenta,
  EstadoDeCuentaDelCliente,
  LineaDelEstadoDeCuenta,
  TxDeEstadoDeCuenta,
} from "./consultas/ver-estado-de-cuenta";
export {
  ORIGEN_DE_LA_COBRANZA_DE_VENTA,
  ORIGEN_DEL_CARGO_DE_VENTA,
} from "./dominio/cargo-de-venta";
export type { MovimientoAReferir } from "./consultas/ver-estado-de-cuenta";
export { ORIGEN_DE_LA_COBRANZA_A_CUENTA } from "./dominio/cobranza-a-cuenta";
export {
  armarHojaDeLaExportacion,
  type RotulosDeLaExportacion,
} from "./dominio/hoja-de-la-exportacion";
export type { CuentasDeConsumoParaVender } from "./casos-de-uso/puertos-de-venta";
export type {
  ClienteParaVender,
  EntradaDeVerClienteParaVender,
  ErrorAlVerClienteParaVender,
} from "./casos-de-uso/ver-cliente-para-vender";
// T1b: la cobranza a cuenta del cliente y su saldo a favor (DEC-CCL-011 a 014).
export {
  crearCasosDeCobranzaACuenta,
  crearConsultasDeCobranzaACuenta,
  crearConsultasDeSenasAplicadas,
  crearConsultasDeCobrarDeuda,
} from "./casos-de-uso/casos-de-cobranza-a-cuenta";
export {
  type CobroYaHecho,
  type DeudaParaCobrarDelCliente,
  type RepartoMostrado,
  type HojaDeLaDeuda,
} from "./casos-de-uso/lecturas-de-cobrar-deuda";
export {
  LARGO_MAXIMO_DE_LA_BUSQUEDA_DE_DEUDORES,
  type DeudorEncontrado,
} from "./casos-de-uso/buscar-deudores";
export {
  DECLARACIONES_DE_COBRANZA_A_CUENTA,
  DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA,
  DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA,
  DECLARACIONES_DE_SENAS_APLICADAS,
} from "./casos-de-uso/declaraciones-de-cobranza-a-cuenta";
export type {
  EntradaDePrevisualizarCobranzaACuenta,
  ErrorAlPrevisualizarCobranzaACuenta,
  VistaPreviaDeLaCobranza,
} from "./casos-de-uso/previsualizar-cobranza-a-cuenta";
export type {
  ErrorAlVerSaldoAFavor,
  SaldoAFavorDelCliente,
} from "./casos-de-uso/saldo-a-favor-del-cliente";
export { MOVIMIENTOS_MAXIMOS_DEL_CLIENTE } from "./casos-de-uso/saldo-a-favor-del-cliente";
export type {
  EntradaDeCobrarACuenta,
  SalidaDeCobrarACuenta,
  ErrorAlCobrarACuenta,
  TxDeCobranzaACuenta,
} from "./casos-de-uso/cobranza-a-cuenta";
// La pieza única de cobrar al cliente dentro de la transacción de quien llama (la usan la cobranza a cuenta y, después, las reservas): ver su contrato en el archivo.
export {
  cobrarAlClienteEnTx,
  UNICAS_DE_LA_COBRANZA,
  type DependenciasDeCobrarAlCliente,
  type ErrorAlCobrarAlClienteEnTx,
} from "./casos-de-uso/cobrar-al-cliente-en-tx";
export type { DestinoDelCobro } from "./dominio/cobranza-a-cuenta";
export type {
  EntradaDeAnularCobranzaACuenta,
  SalidaDeAnularCobranzaACuenta,
  ErrorAlAnularCobranzaACuenta,
} from "./casos-de-uso/anular-cobranza-a-cuenta";
export {
  anularLaSenaEnElLibroEnTx,
  type ErrorAlAnularLaSenaEnElLibro,
} from "./casos-de-uso/anular-sena-en-el-libro";
export {
  devolverLaSenaEnElLibroEnTx,
  type ErrorAlDevolverLaSenaEnElLibro,
} from "./casos-de-uso/devolver-sena-en-el-libro";
export {
  retenerLaSenaEnElLibroEnTx,
  type ErrorAlRetenerLaSenaEnElLibro,
} from "./casos-de-uso/retener-sena-en-el-libro";
export type {
  EntradaDeAplicarSaldoAFavor,
  SalidaDeAplicarSaldoAFavor,
  ErrorAlAplicarSaldoAFavor,
} from "./casos-de-uso/saldo-a-favor";
export type {
  CajaParaCuentaCorriente,
  CobroDeLaCobranza,
  CodigoDeCajaParaCuentaCorriente,
} from "./casos-de-uso/puertos-de-caja";
// C (0211): la compensación entre las dos cuentas de una misma parte (DEC-CCL-023).
export { crearCasosDeCompensacion } from "./casos-de-uso/casos-de-compensacion";
export {
  DECLARACIONES_DE_COMPENSACION,
  DECLARACIONES_DE_CONSULTAS_DE_COMPENSACION,
} from "./casos-de-uso/declaraciones-de-compensacion";
export { crearConsultasDeCompensacion } from "./consultas/consultas-de-compensacion";
// 0277: lo que un cliente ya debía al empezar a usar el sistema (dueño, 29/12/2026, A-115).
export { crearCasosDeSaldoInicial } from "./casos-de-uso/saldo-inicial";
export {
  DECLARACIONES_DE_SALDO_INICIAL,
  DECLARACIONES_DE_CONSULTAS_DE_SALDO_INICIAL,
} from "./casos-de-uso/declaraciones-de-saldo-inicial";
export {
  COMPENSACIONES_MAXIMAS_EN_LA_HOJA,
  type CargoDeLaHoja,
  type CompensacionDeLaHoja,
  type ErrorAlVerLaHojaDeCompensacion,
  type HojaDeLaCompensacion,
  type TxDeHojaDeCompensacion,
} from "./consultas/hoja-de-la-compensacion";
export type {
  ApoyoDeLaCompensacion,
  CargoParaNombrar,
  DocumentoDeUnCargo,
  VentaSinFactura,
  VentasDeLaCompensacion,
} from "./casos-de-uso/puertos-de-compensacion";
export type {
  EntradaDeCompensarCuentas,
  ErrorAlCompensarCuentas,
  LineaDelPedido,
  SalidaDeCompensarCuentas,
  TxDeCompensacion,
} from "./casos-de-uso/compensar-cuentas";
export type {
  EntradaDeAnularCompensacion,
  ErrorAlAnularCompensacion,
  SalidaDeAnularCompensacion,
} from "./casos-de-uso/anular-compensacion";
export type { CobroReciente } from "./casos-de-uso/cobro-reciente";

export { repetirSiOtroGano } from "./casos-de-uso/comun";
export type { QuienPuedeCobrarse } from "./casos-de-uso/cliente-del-cobro";
export type { SenaAplicadaDelCliente } from "./casos-de-uso/senas-aplicadas-del-cliente";
