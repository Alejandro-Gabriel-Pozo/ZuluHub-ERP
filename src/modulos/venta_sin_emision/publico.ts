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
  FacturaConDiferencia,
  FacturaSinCobro,
  TipoDeCobro,
  TramoSinNumero,
  VinculoConCobroAnulado,
} from "./persistencia/lecturas-de-controles";
