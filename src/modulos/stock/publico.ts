/**
 * Entrada pública del módulo de stock (ADR-001; E5): los demás módulos (ventas, cierre, la composición) solo importan de acá. Trae los casos de uso
 * y las consultas con sus declaraciones (X1), los puertos que ofrece a ventas y a compras (`puertos.ts`), el aporte al cierre del día, el núcleo que
 * escribe un movimiento en la transacción de otro módulo y la persistencia que la composición arma sobre la conexión de cada transacción.
 */
// Lo que stock revisa al cierre del día: el puerto de `cierre` que la composición registra (E5-T8).
export { aporteDeStock, CONTROLES_DE_STOCK, type TxDeAporteDeStock } from "./aporte-al-cierre";
export { crearGanchoDeSucursalDeStock } from "./gancho-de-sucursal";
export { sePideLote } from "./casos-de-uso/perillas-de-stock";
export { DECLARACIONES as DECLARACIONES_DE_STOCK } from "./casos-de-uso/declaraciones";
export { DECLARACIONES_DE_CONSULTAS as DECLARACIONES_DE_CONSULTAS_DE_STOCK } from "./consultas/declaraciones";
export { crearCasosDeUsoDeStock, type CasosDeUsoDeStock } from "./casos-de-uso/casos-de-uso";
export { crearConsultasDeStock, type ConsultasDeStock } from "./consultas/consultas";
export type {
  DependenciasDeConsultasDeStock,
  DependenciasDeStock,
  TxDeConsultasDeStock,
  TxDeStock,
} from "./casos-de-uso/contrato";
export type { ErrorDeStock } from "./casos-de-uso/errores";
export type {
  EntradaDeCrearDeposito,
  EntradaDeEditarDeposito,
  EntradaDeCambiarActivoDeDeposito,
  SalidaDeCrearDeposito,
  SalidaDeEditarDeposito,
  SalidaDeCambiarActivoDeDeposito,
} from "./casos-de-uso/depositos";
export type {
  EntradaDeExportarExistencias,
  EntradaDeExportarMovimientos,
  SalidaDeExportarExistencias,
  SalidaDeExportarMovimientos,
} from "./casos-de-uso/exportaciones";
export type { FilaDeMovimientoParaExportar } from "./persistencia/lecturas-para-exportar";
export { CONFIRMACION_DE_CUENTAS_ABIERTAS } from "./casos-de-uso/articulos";
export type { CuentasAbiertasConElProducto } from "./casos-de-uso/contrato";
export type {
  EntradaDeControlarArticulo,
  EntradaDeDejarDeControlar,
  SalidaDeControlarArticulo,
  SalidaDeDejarDeControlar,
} from "./casos-de-uso/articulos";
export type {
  EntradaDeAjustar,
  EntradaDeRegistrarEntrada,
  EntradaDeRegistrarSalida,
  EntradaDeTransferir,
  RenglonDeAjuste,
  SalidaDeAjustar,
  SalidaDeRegistrarEntrada,
  SalidaDeRegistrarSalida,
  SalidaDeTransferir,
} from "./casos-de-uso/movimientos";
export type {
  EntradaDeAnularMovimiento,
  SalidaDeAnularMovimiento,
} from "./casos-de-uso/anulaciones";
export type {
  EntradaDeAbrirConteo,
  EntradaDeCancelarConteo,
  EntradaDeRegistrarConteo,
  SalidaDeAbrirConteo,
  SalidaDeCancelarConteo,
  SalidaDeRegistrarConteo,
} from "./casos-de-uso/conteos";
export { MOTIVOS_DE_DIFERENCIA, type MotivoDeDiferencia } from "./dominio/motivos-de-diferencia";
export type {
  EntradaDeAplicarConteo,
  MarcaPedida,
  RespuestaDeConteo,
  SalidaDeAplicarConteo,
} from "./casos-de-uso/aplicar-conteo";
export type {
  ComponenteDeEntrada,
  EntradaDeGuardarComposicion,
  EntradaDeRetirarComposicion,
  SalidaDeGuardarComposicion,
  SalidaDeRetirarComposicion,
} from "./casos-de-uso/composiciones";
export type {
  EntradaDeGuardarComposicionPropia,
  EntradaDeVolverALaCentral,
  SalidaDeVolverALaCentral,
} from "./casos-de-uso/composiciones-propias";
export type { RenglonPedido } from "./casos-de-uso/movimientos-comun";
// El núcleo que escribe un movimiento en la transacción de OTRO módulo (salida por venta, reversión y entrada por origen: E5-T7 y E12).
export {
  buscarRepeticion,
  registrarMovimientoEnTx,
  type MovimientoRegistrado,
  type PedidoDeMovimiento,
} from "./casos-de-uso/movimiento-en-tx";
// E6: lo que la producción reutiliza de stock (una regla, un lugar): el guard, la explosión, el espejo de un movimiento, los faltantes y las constantes del libro.
export {
  autorizar as autorizarEnStock,
  exigirAlcanceDeSucursal,
  traducir as traducirDeStock,
} from "./casos-de-uso/comun";
export { anularPorEspejoEnTx } from "./casos-de-uso/espejo-de-movimiento";
export { evaluarFaltantes } from "./casos-de-uso/faltantes";
export { loteParaElExcedente, saldoBajoCerradura } from "./casos-de-uso/saldo-para-conciliar";
export { productosParaExplotar } from "./casos-de-uso/lectura-de-venta";
export { CONTROL_DE_NEGATIVO } from "./casos-de-uso/movimiento-en-tx";
export { CONTROL_DE_LOTE_VENCIDO } from "./casos-de-uso/lote-vencido";
export { leerCantidad, leerDetalle, MAXIMO_DE_RENGLONES } from "./casos-de-uso/movimientos-comun";
export { fechaValida as fechaCivilValida } from "./dominio/disponibilidad";
export { explotarConsumo, type ProductoParaExplotar } from "./dominio/explosion";
export {
  CLASES_DE_MOVIMIENTO,
  ORIGEN_CONCILIACION_DE_TANDA,
  ORIGEN_TRANSFORMACION,
} from "./dominio/movimiento";
export type { SentidoDeLosLotes } from "./dominio/lotes";
export {
  MOTIVO_CONSUMO_DE_TRANSFORMACION,
  MOTIVO_PRODUCTO_DE_TRANSFORMACION,
  motivosManualesDe,
} from "./dominio/motivos";
export type { LoteDeEntrada, LotesDelPedido } from "./casos-de-uso/lotes-del-libro";
export type { ControlDeStock } from "./casos-de-uso/errores";
export { huellaDeComando, type CampoDeHuella, type RenglonDeHuella } from "./dominio/huella";
export { traducirMovimiento } from "./casos-de-uso/movimientos-comun";
// Los puertos que stock ofrece a ventas y a compras (E5-T7): contratos, fábricas y los tipos de lo que entra y sale de cada uno.
export {
  crearAjusteDeCostoPorOrigen,
  crearArticulosDeVenta,
  crearConsumoDeStock,
  crearCorreccionDeRecepcion,
  crearDepositoDeVenta,
  crearEntradaPorOrigen,
  crearExistenciaParaMostrar,
  crearPuertosDeStock,
  crearReversionDeStock,
  crearSalidaPorOrigen,
  type AjusteDeCostoPorOrigen,
  type ArticulosDeVenta,
  type ConsumoDeStock,
  type CorreccionDeRecepcion,
  type DepositoDeVenta,
  type DependenciasDePuertosDeStock,
  type EntradaPorOrigen,
  type ExistenciaParaMostrar,
  type PuertosDeStock,
  type ReversionDeStock,
  type SalidaPorOrigen,
} from "./puertos";
export type { EntradaDeAjusteDeCosto, SalidaDeAjusteDeCosto } from "./casos-de-uso/ajuste-de-costo";
export type {
  AvisoDeSalidaPorVenta,
  ControlDeUnProducto,
  EntradaDeAnulacionPorOrigen,
  EntradaDeCorreccionDeRecepcion,
  EntradaDeEntradaPorOrigen,
  EntradaDeReversionPorOrigen,
  EntradaDeSalidaPorOrigen,
  EntradaDeSalidaPorVenta,
  ExistenciaDeProducto,
  OpcionVendida,
  OrigenDeDevolucion,
  OrigenDeRecepcion,
  OrigenDeVenta,
  RenglonDeEntradaPorOrigen,
  RenglonDeVenta,
  SalidaDeAnulacionPorOrigen,
  SalidaDeCorreccionDeRecepcion,
  SalidaDeEntradaPorOrigen,
  SalidaDeReversionPorOrigen,
  SalidaDeSalidaPorOrigen,
  SalidaDeSalidaPorVenta,
  TxDeLecturaDeStock,
} from "./casos-de-uso/tipos-de-puertos";
export type { ComponenteDeLaReceta, ComposicionDeProducto } from "./consultas/composiciones";
export type { DepositoDeLista } from "./consultas/depositos";
export {
  MAXIMO_DE_DIAS_POR_VENCER,
  type LoteQueVence,
  type LotesDeUnArticulo,
} from "./consultas/lotes";
export type {
  CursorDeExistencias,
  EntradaDeExistencias,
  ExistenciaDeLista,
  PaginaDeExistencias,
} from "./consultas/existencias";
export type {
  CabeceraDeMovimiento,
  CursorDeLibro,
  EntradaDeLibroDeArticulo,
  FichaDeMovimiento,
  PaginaDeLibro,
  RenglonDeFicha,
} from "./consultas/libro";
export type {
  ArticuloControlado,
  CursorDeMovimientosDeDeposito,
  EntradaDeMovimientosDeDeposito,
  MovimientoDeDeposito,
  PaginaDeMovimientosDeDeposito,
} from "./consultas/libro-del-deposito";
export type {
  CandidatoDeConteo,
  ConteoDeLista,
  CursorDeCandidatos,
  ExplicacionDeFicha,
  FichaDeConteo,
  PaginaDeCandidatos,
  RegistroDeFicha,
} from "./consultas/conteos";
export type {
  CostoCongeladoDeRenglon,
  EntradaDeCostoDeRenglon,
  EntradaDeExistenciaValorizada,
  EntradaDeExistenciasValorizadas,
  EntradaDeUltimoCostoDeCompra,
  ExistenciaValorizada,
  ExistenciasValorizadas,
  FilaDeExistenciaValorizada,
  UltimoCostoDeCompra,
} from "./consultas/costos";
export type {
  EntradaDeCoberturaDeInsumos,
  EntradaDeCoberturaDeUnaVenta,
  InsumoSinCobertura,
} from "./consultas/cobertura-de-consumo";
export type {
  EntradaDeExcepcionesDeUnaVenta,
  EntradaDeExcepcionesDelDia,
  ExcepcionDeNegativo,
  ExcepcionesDelDia,
} from "./consultas/excepciones-de-negativo";
export type {
  ComparacionConElAnterior,
  DiferenciaObservada,
  EntradaDeDiferenciaObservada,
  FilaDeDiferenciaObservada,
  MotivoSinDatoSuficiente,
  PeriodoObservado,
  RecetaReal,
  SentidoDeTendencia,
} from "./consultas/diferencia-observada";
export type {
  CambioDeComponente,
  ComparacionDeVersiones,
  FichaDeCocina,
  FichaDeReceta,
  LadoDeUnCambio,
  LineaDeCocina,
  LineaDeFicha,
  VentaDeFicha,
  VersionDeReceta,
} from "./consultas/recetas";
export type {
  EntradaDeIngredientes,
  EntradaDeListarRecetas,
  IngredienteParaReceta,
  PaginaDeIngredientes,
  PaginaDeRecetas,
  RecetaDeLista,
  RecetaDeProducto,
  VistaPreviaDeReceta,
} from "./consultas/recetas-para-pantalla";
export type { RecetaDeSucursal } from "./consultas/receta-de-sucursal";
export type { DiferenciaDeSaldo } from "./persistencia/lecturas-del-libro";
export { COLUMNAS_DE_STOCK, type StockDb } from "./persistencia/esquema";
export { ERRORES_DE_STOCK_POR_RESTRICCION } from "./persistencia/errores-por-restriccion";
export {
  COLUMNAS_DE_CATALOGO_QUE_LEE_STOCK,
  DECIMALES_DE_CATALOGO_QUE_LEE_STOCK,
} from "./persistencia/tablas";
export {
  crearRepositoriosDeStock,
  type RepositoriosDeStock,
} from "./persistencia/repositorios-de-stock";
export { llaveDeSaldo, type ParDeSaldo } from "./persistencia/repositorio-de-movimientos";
export {
  ESTADOS_DE_CONTEO,
  USOS_DE_DEPOSITO,
  type Articulo,
  type Conteo,
  type Deposito,
  type Movimiento,
  type RegistroGuardado,
  type RenglonGuardado,
  type UsoDeDeposito,
} from "./persistencia/modelo";
