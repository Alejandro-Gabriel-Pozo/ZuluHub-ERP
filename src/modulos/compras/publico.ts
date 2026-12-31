/**
 * Entrada pública del módulo de compras (ADR-001; E9): los demás módulos (la composición, E6 para el costo de las recetas) solo importan de acá. Trae los casos
 * de uso y las consultas con sus declaraciones (X1) y la persistencia que la composición arma sobre la conexión de cada transacción.
 */
export { DECLARACIONES as DECLARACIONES_DE_COMPRAS } from "./casos-de-uso/declaraciones";
export { DECLARACIONES_DE_CONSULTAS as DECLARACIONES_DE_CONSULTAS_DE_COMPRAS } from "./consultas/declaraciones";
export { crearCasosDeUsoDeCompras, type CasosDeUsoDeCompras } from "./casos-de-uso/casos-de-uso";
export { crearManejadorDeEnviarPedidoDePago } from "./casos-de-uso/enviar-correo-del-pedido";
export {
  crearIngestaDeRespuestaDePedido,
  type DependenciasDeLaIngesta,
  type EntradaDeLaIngesta,
  type ErrorDeLaIngesta,
  type SalidaDeLaIngesta,
} from "./casos-de-uso/ingerir-respuesta-de-pedido";
export { tokenDeLaDireccionDeRespuesta } from "./dominio/respuesta-recibida";
export {
  autenticidadDeLaRespuesta,
  type AutenticidadDeRespuesta,
} from "./dominio/autenticidad-de-respuesta";
export { crearIngestaDeCorreoSinPedido } from "./casos-de-uso/ingerir-correo-sin-pedido";
export { crearIngestaDeRebote } from "./casos-de-uso/ingerir-rebote-de-pedido";
export {
  claveDelGuardadoDeAdjuntos,
  crearManejadorDeGuardarAdjuntos,
  TRABAJO_GUARDAR_ADJUNTOS_DE_RESPUESTA,
} from "./casos-de-uso/guardar-adjuntos-de-respuesta";
export { TRABAJO_ENVIAR_PEDIDO_DE_PAGO } from "./casos-de-uso/enviar-pedido-de-pago";
export {
  CLASE_DE_LA_NOTA_DE_CREDITO,
  CLASE_DE_LA_NOTA_DE_DEBITO,
  CLASE_DEL_CARGO_DE_FACTURA,
  CLASE_DEL_PAGO,
  DETALLE_DE_LA_ANULACION_DE_LA_NOTA,
  DETALLE_DE_LA_ANULACION_DEL_CARGO,
  DETALLE_DE_LA_ANULACION_DEL_PAGO,
  ORIGEN_DE_LA_NOTA,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_PAGO,
  claveDeLaAnulacionDeLaNota,
  claveDeLaAnulacionDelCargo,
  claveDeLaAnulacionDelPago,
  claveDeLaImputacionDeLaNota,
  claveDeLaImputacionDelPago,
  claveDeLaNota,
  claveDelCargo,
  claveDelPago,
} from "./dominio/cargo-de-factura";
export {
  CLASE_DE_LA_RETENCION,
  CLASE_DEL_CREDITO_A_FAVOR,
  CLASE_DEL_PAGO_A_CUENTA,
  DETALLE_DE_LA_ANULACION_DEL_PAGO_A_CUENTA,
  ORDEN_DEL_EXCEDENTE,
  ORDEN_DEL_PAGO_A_CUENTA,
  ORIGEN_DEL_PAGO_A_CUENTA,
  claveDeLaImputacionDelPagoACuenta,
  claveDelAsientoDelPagoACuenta,
  claveDeLaAnulacionDeRetencion,
  claveDelEspejoDelPagoACuenta,
  ordenDeLaRetencion,
} from "./dominio/pago-a-cuenta";
export {
  repartirElPagoACuenta,
  type CargoParaElReparto,
} from "./dominio/reparto-del-pago-a-cuenta";
export {
  CLASE_DEL_AJUSTE_DE_SALDO,
  DIRECCIONES_DEL_AJUSTE,
  ORIGEN_DEL_AJUSTE_DE_SALDO,
  claveDelEspejoDelAjuste,
  idDelAjusteDeSaldo,
  type DireccionDelAjuste,
} from "./dominio/ajuste-de-saldo";
export {
  CLASE_DEL_REINTEGRO,
  DETALLE_DE_LA_ANULACION_DEL_REINTEGRO,
  ORDEN_DEL_REINTEGRO,
  ORIGEN_DEL_REINTEGRO,
  TIPOS_DE_CREDITO,
  claveDeLaImputacionDelReintegro,
  claveDelAsientoDelReintegro,
  claveDelEspejoDelReintegro,
  esCreditoReintegrable,
  origenDelLibroDelCredito,
  tipoDeCreditoDelOrigen,
  type TipoDeCredito,
} from "./dominio/reintegro-de-proveedor";
export type {
  CodigoDelLibroDeReintegros,
  CreditoAReintegrar,
  DependenciasDeReintegros,
  LibroDeReintegros,
} from "./casos-de-uso/libro-de-reintegros";
export { TIPOS_DE_RETENCION, type TipoDeRetencion } from "./dominio/retencion";
export { leerMotivoDeLaDiferencia } from "./dominio/diferencia-del-total";
export {
  claveDeLaAplicacion,
  claveDeLaDesaplicacion,
  repartirLaAplicacion,
  repartirLoDeshecho,
  type AsientoAbierto,
} from "./dominio/aplicacion-de-anticipo";
export { crearConsultasDeCompras, type ConsultasDeCompras } from "./consultas/consultas";
export { causaDelEnvio, type CausaDelEnvio } from "./dominio/motivos-del-envio";
export type { ControlDeStockParaComprar } from "./casos-de-uso/control-de-stock-para-comprar";
export type {
  AvisoDeCajaBajoCero,
  CodigoDeEgresoDeCaja,
  CodigoDelLibroDeProveedores,
  LibroDeProveedores,
  DependenciasDeCompras,
  DependenciasDeConsultasDeCompras,
  EgresoDeCaja,
  SalidasParaCompras,
  TxDeCompras,
  TxDeConsultasDeCompras,
} from "./casos-de-uso/contrato";
export type { IvaDeLaEmpresa, VigenciaDeLosDatosFiscales } from "./casos-de-uso/iva-de-la-empresa";
export {
  ALICUOTAS_DE_COMPRA,
  PUNTO_DE_VENTA_MAXIMO,
  PUNTO_DE_VENTA_MINIMO,
  TIPOS_DE_COMPROBANTE_DE_PROVEEDOR,
  TIPOS_DE_TRIBUTO_QUE_SE_CARGAN,
  type TipoDeComprobanteDeProveedor,
  type TipoDeTributoQueSeCarga,
} from "./dominio/comprobante";
export {
  CONDICIONES_DE_IVA_DE_LA_EMPRESA,
  type CondicionDeIvaDeLaEmpresa,
} from "./dominio/comprobante";
export { MEDIOS_DE_PAGO, type MedioDePago } from "./dominio/pago";
export type { ErrorDeCompras, ErrorDeDevolucion } from "./casos-de-uso/errores";
export {
  NIVELES_DE_COMPRA,
  NIVELES_ESTANDAR_DE_COMPRA,
  NIVEL_INICIAL_DE_COMPRA,
  esNivelDeCompra,
  type NivelDeCompra,
} from "./dominio/niveles";
export type { NivelDeComprasVigente } from "./consultas/nivel";
export type { DiferenciaDeLista, DocumentoVinculable } from "./consultas/diferencias";
export { RESOLUCIONES_CON_DOCUMENTO } from "./dominio/diferencias";
export { leerImporte as leerImporteEnCentavos } from "./dominio/decimal";
export type { RubroDeGasto } from "./persistencia/repositorio-de-rubros-de-gasto";
export type { EstadoDeGasto } from "./casos-de-uso/lectura-de-gastos";
export type { SalidaParaMarcar } from "./dominio/marca-de-salida";
export type {
  MarcaVigenteDeUnGasto,
  SalidaParaElegir,
  SalidasDeUnGasto,
} from "./consultas/salidas-de-un-gasto";
export {
  FORMA_DEL_CURSOR as FORMA_DEL_CURSOR_DE_COMPRAS,
  type CompraDeLista,
  type FacturaDeLista,
  type FichaDeCompra,
  type PaginaDeCompras,
} from "./casos-de-uso/lectura";
export type {
  EstadoDeFacturaSeparada,
  EstadoDeRecepcionSeparada,
} from "./dominio/recepcion-separada";
export {
  CAUSAS_DE_CORRECCION,
  MAXIMO_DE_LA_NOTA_DE_CORRECCION,
  type CausaDeCorreccion,
} from "./dominio/correccion-de-lo-recibido";
export {
  FORMA_DEL_CURSOR_DE_DEVOLUCIONES,
  type DevolucionDeDetalle,
  type DevolucionDeLista,
  type MotivoDeDevolucion,
} from "./casos-de-uso/lectura-devoluciones";
export type { EstadoDeDevolucion } from "./persistencia/repositorio-de-devoluciones";
export { FORMA_DEL_CURSOR_SEPARADO as FORMA_DEL_CURSOR_DE_RECEPCIONES } from "./casos-de-uso/lectura-separada";
export type {
  FacturaSeparadaDeLista,
  FichaDeRecepcionSeparada,
  PaginaDe as PaginaDeSeparadas,
  RecepcionSeparadaDeLista,
} from "./casos-de-uso/lectura-separada";
export type {
  ConciliacionDeFactura,
  FichaDeFacturaSeparada,
  LineaDeFacturaSeparada,
  RecibidoPorSucursal,
} from "./casos-de-uso/lectura-de-factura";
export type {
  LineaFacturadaParaConciliar,
  LineaRecibidaParaConciliar,
  PropuestaDeConciliacion,
} from "./casos-de-uso/proponer-conciliacion";
export type {
  EntradaDeComprobanteDeFicha,
  EntradaDePuntoDeVenta,
  EntradaDeResolverPedido,
  SalidaDeCambioDeFicha,
  SalidaDePedirFicha,
  SalidaDeResolverPedido,
} from "./casos-de-uso/ficha";
export type { FichaDelProveedorParaCompras, OfertaDeProducto } from "./consultas/ficha";
export {
  crearRepositoriosDeCompras,
  type RepositoriosDeCompras,
} from "./persistencia/repositorios-de-compras";
export { ERRORES_DE_COMPRAS_POR_RESTRICCION } from "./persistencia/errores-por-restriccion";
export {
  armarCabecera,
  armarDetalle,
  armarResumen,
  COLUMNAS_DE_CABECERA,
  COLUMNAS_DE_DETALLE,
  COLUMNAS_DE_RESUMEN,
  type ColumnaDeCabecera,
  type ColumnaDeDetalle,
  type ColumnaDeResumen,
} from "./dominio/exportacion/armar-hojas";
export {
  armarPagos,
  COLUMNAS_DE_PAGOS,
  type ColumnaDePagos,
} from "./dominio/exportacion/armar-hoja-de-pagos";
export type { Celda, HojaDeExportacion } from "./dominio/exportacion/celdas";
export type { CompraParaExportar, RotulosDeExportacion } from "./dominio/exportacion/datos";
export {
  FILAS_MAXIMAS_DE_LA_EXPORTACION,
  periodoDeLaExportacionValido,
} from "./dominio/exportacion/limites";
export { armarElLibro } from "./dominio/libro-iva/armar-libro";
export {
  ALICUOTAS_DEL_LIBRO,
  type ComprobanteParaElLibro,
  type AlicuotaDelLibro,
  type ClaseDeComprobanteDelLibro,
  type FilaDelLibro,
  type LibroIvaCompras,
  type TotalesDelLibro,
} from "./dominio/libro-iva/datos";
export type { EntradaDelLibroIva } from "./consultas/libro-iva";
export { armarElInforme as armarElInformeDeGasto } from "./dominio/gasto-por-rubro/armar-informe";
export type {
  FilaDelInforme as FilaDelInformeDeGasto,
  InformeDeGasto,
  SalidaConFactura as SalidaConFacturaDelInformeDeGasto,
} from "./dominio/gasto-por-rubro/datos";
export type { EntradaDelInformeDeGasto } from "./consultas/gasto-por-rubro";
export type {
  SalidaDeCajaDelInforme,
  SalidasDelInformeDeGasto,
} from "./casos-de-uso/salidas-del-informe-de-gasto";
export type {
  EntradaDeExportarCompras,
  SalidaDeExportarCompras,
} from "./casos-de-uso/exportar-compras";
export { FORMA_DEL_CURSOR_DE_ORDENES } from "./casos-de-uso/lectura-ordenes";
export type { CoberturaDeOrden, EstadoDeOrden } from "./dominio/orden-de-compra";
export type { CodigoDeIngresoDeCaja, IngresoDeCaja } from "./casos-de-uso/ingreso-de-caja";
export {
  crearLecturaPublicaDePedidos,
  type LecturaPublicaDePedidos,
  type PublicoDePedidoDb,
} from "./persistencia/lector-publico-de-pedido";
export { etiquetaDelPedido } from "./dominio/mensaje-del-pedido";
export { MAXIMO_DE_FACTURAS_DEL_PEDIDO } from "./casos-de-uso/pedibilidad";
export type { CuentaBancariaDelProveedor, EstadoDeLaCuenta } from "./consultas/cuentas-bancarias";
export type {
  EntradaDeCargarCuenta,
  EntradaDeConfirmarCuenta,
  EntradaDeMarcarProblema,
} from "./casos-de-uso/cuentas-bancarias";
export type { EntradaDeReenviarPedido } from "./casos-de-uso/reenviar-pedido-de-pago";
export {
  crearRepasoDeFacturasCambiadas,
  TRABAJO_AVISAR_CAMBIO_DE_FACTURA,
} from "./casos-de-uso/detectar-cambios-de-pedidos";
export { crearManejadorDeAvisarCambio } from "./casos-de-uso/enviar-aviso-de-cambio";
export { lineaDelCambio } from "./dominio/aviso-de-cambio";
export { ACCIONES_DE_LA_FICHA_DE_COMPRA } from "./consultas/compras";
export { ACCIONES_DE_LAS_NOTAS_DE_UNA_FACTURA } from "./consultas/notas-de-credito";
