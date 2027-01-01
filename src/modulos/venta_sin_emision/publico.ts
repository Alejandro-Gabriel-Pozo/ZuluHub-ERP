/**
 * La entrada al módulo `venta_sin_emision` («Comprobantes de venta cargados»): el registro documental de las facturas y las notas que la empresa hizo AFUERA (en ARCA o en otro
 * sistema). Entre módulos se entra SOLO por acá. Nunca emite, nunca pide un CAE y nunca llama a ARCA ni a su adaptador (DEC-CVC-012, brief §1b). CVC-2a dejó declarado el módulo
 * (`en_desarrollo`, sin permisos para nadie hasta que se abra) y sus permisos; CVC-2b suma los casos de uso de puntos de venta externos y conceptos; CVC-2c, los del comprobante (cargar, completar, anular y corregir).
 */
export {
  crearRepositoriosDeVentaSinEmision,
  type RepositoriosDeVentaSinEmision,
} from "./persistencia/repositorios-de-venta-sin-emision";
export { ERRORES_DE_VENTA_SIN_EMISION_POR_RESTRICCION } from "./persistencia/errores-por-restriccion";
export type { VentaSinEmisionDb } from "./persistencia/esquema";
export type {
  ControlDelTopeDeConsumidorFinal,
  LecturaDeEmisores,
  LecturaDeLetrasDelEmisor,
  LecturaDePuntosDelSistema,
  TxDeVentaSinEmision,
  CuentaDelComprobante,
  DeudaDeLasVentasVinculadas,
  ErrorDelCargo,
} from "./casos-de-uso/contrato";
export { cobrosConVinculoVigente } from "./casos-de-uso/cobros-con-vinculo-vigente";
export type { ErrorDeVentaSinEmision } from "./casos-de-uso/errores";
export {
  crearCasosDeUsoDeVentaSinEmision,
  type CasosDeUsoDeVentaSinEmision,
} from "./casos-de-uso/casos-de-uso";
export { DECLARACIONES as DECLARACIONES_DE_VENTA_SIN_EMISION } from "./casos-de-uso/declaraciones";
export {
  crearConsultasDeVentaSinEmision,
  type ConsultasDeVentaSinEmision,
} from "./consultas/controles";
export { DECLARACIONES_DE_CONSULTAS_DE_VENTA_SIN_EMISION } from "./consultas/declaraciones";
export type { Concepto } from "./persistencia/repositorio-de-conceptos";
export type { EmisorParaElegir, PuntoParaLaLista } from "./consultas/listas";
export type {
  DatosParaCargar,
  EntradaDeLasFacturasParaUnaNota,
  EntradaDeLosDatosParaCargar,
  EntradaDelTopeDelComprobante,
  EstadoDelTope,
  PuntoParaCargar,
} from "./consultas/datos-para-cargar";
export type {
  BusquedaDeFactura,
  FacturaCandidata,
  MedioParaElegir,
} from "./persistencia/lecturas-para-cargar";
export type {
  EntradaDeExportarComprobantes,
  SalidaDeExportarComprobantes,
} from "./casos-de-uso/exportar-comprobantes";
export type {
  ComprobanteDeLaLista,
  DetalleDelComprobante,
  EntradaDeLaListaDeComprobantes,
  ListaDeComprobantes,
  SucursalDeLaLista,
} from "./consultas/comprobantes";
export type {
  ComprobanteReemplazado,
  ReferenciaAComprobante,
  LineaDelDetalle,
  NotaSobreLaFactura,
} from "./persistencia/lecturas-de-comprobantes";
export type {
  CobroParaVincular,
  CobroVinculado,
  FacturaConDiferencia,
  FacturaSinCobro,
  TipoDeCobro,
  TramoSinNumero,
  VinculoConCobroAnulado,
} from "./persistencia/lecturas-de-controles";

// CVC-7a: la lectura de los archivos de ARCA (modelo interno, lector del CSV, interpretación estricta y límites). El lector del .xlsx vive en su adaptador y lo cablea la composición.
export { leerCsv } from "./dominio/importacion/lector-de-csv";
export { formatoPorContenido, interpretarTabla } from "./dominio/importacion/interpretar-tabla";
export type { ResultadoDeLaInterpretacion } from "./dominio/importacion/interpretar-tabla";
export type {
  FilaConProblema,
  FilaDeComprobanteImportado,
  MotivoDeFilaConProblema,
} from "./dominio/importacion/fila-importada";
export {
  BYTES_MAXIMOS_DEL_ARCHIVO,
  COLUMNAS_MAXIMAS,
  FILAS_MAXIMAS_DE_DATOS,
  CARACTERES_MAXIMOS_POR_CELDA,
} from "./dominio/importacion/limites";
export type { ErrorDeArchivo, TablaDeCeldas } from "./dominio/importacion/tabla";
export { TOLERANCIA_DE_CIERRE_DE_IMPORTACION } from "./dominio/importacion/tolerancia";

// CVC-3c: los topes de una carga manual (líneas y cobros por comprobante), para que la frontera web acote el pedido con los mismos números.
export { LINEAS_MAXIMAS_POR_COMPROBANTE } from "./dominio/desglose";
export { MAYOR_NUMERO_DE_TICKET } from "./consultas/controles";
export { MAXIMO_DE_COBROS_POR_COMPROBANTE } from "./casos-de-uso/vinculos-en-tx";
export type {
  SalidaDeConfirmarUnLote,
  SalidaDeLaVistaPrevia,
} from "./casos-de-uso/importar-comprobantes";
export {
  crearLecturaDeFacturasCargadas,
  type FacturaCargadaDeUnOrigen,
  type LecturaDeFacturasCargadas,
} from "./persistencia/lectura-de-facturas-para-planilla";
export {
  crearLecturaDeNumerosDeComprobantesCargados,
  type LecturaDeNumerosDeComprobantesCargados,
} from "./persistencia/numeros-de-comprobantes";
