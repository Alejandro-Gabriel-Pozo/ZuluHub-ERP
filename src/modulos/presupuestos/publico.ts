/**
 * Lo ÚNICO que otros módulos pueden usar de `presupuestos` (ADR-001). El módulo nace CERRADO (`en_desarrollo`, sin acciones ni pantallas): P1 trae el dominio puro y las tablas (0218); los casos
 * de uso y sus permisos son de P2 (solo servidor). Un presupuesto solo informa: no asienta, no suma saldo, no consume límite ni reserva (DEC-VEN-113).
 */
export {
  ESTADOS_DE_PRESUPUESTO,
  estaVencido,
  puedePasarA,
  sePuedeEditar,
  type EstadoDePresupuesto,
} from "./dominio/estados";
export {
  cotizar,
  type Cotizacion,
  type ErrorAlCotizar,
  type RenglonCotizado,
} from "./dominio/totales";
export {
  crearRepositoriosDePresupuestos,
  type RepositoriosDePresupuestos,
} from "./persistencia/repositorios-de-presupuestos";
export type { PresupuestosDb } from "./persistencia/esquema";
export type {
  DependenciasDePresupuestos,
  LecturaDelMembrete,
  TxDePresupuestos,
} from "./casos-de-uso/contrato";
export type { ErrorDePresupuestos } from "./casos-de-uso/errores";
export {
  crearCasosDeUsoDePresupuestos,
  type CasosDeUsoDePresupuestos,
} from "./casos-de-uso/casos-de-uso";
export { DECLARACIONES as DECLARACIONES_DE_PRESUPUESTOS } from "./casos-de-uso/declaraciones";
export { crearConsultasDePresupuestos, type ConsultasDePresupuestos } from "./consultas/consultas";
export { DECLARACIONES_DE_CONSULTAS as DECLARACIONES_DE_CONSULTAS_DE_PRESUPUESTOS } from "./consultas/declaraciones";
export type { EntradaDeContenido, EntradaDeRenglon, EntradaDeSeccion } from "./dominio/contenido";
export type { EntradaDeDatosDePlantilla } from "./dominio/plantilla";
export type { PlantillaVigente } from "./consultas/plantilla";
export type { DocumentoDePresupuesto } from "./dominio/documento";
export type { PdfDePresupuesto } from "./consultas/pdf";
export {
  CLASES_DE_REFERENCIA,
  type ClaseDeReferencia,
  type SituacionDeReferencia,
} from "./dominio/referencia";
export type { Referencia } from "./persistencia/repositorio-de-referencias";
