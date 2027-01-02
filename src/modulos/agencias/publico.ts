/** La entrada al módulo `agencias` (DEC-RES-221). Nace CERRADO (`en_desarrollo`, sin pantalla). Entre módulos se entra solo por acá. */
export { baseDeLaHabitacion } from "./casos-de-uso/base-de-comision";
export { comisionesDe, type BaseDeComision, type Comisiones } from "./dominio/comision";
export {
  crearRepositoriosDeAgencias,
  type RepositoriosDeAgencias,
} from "./persistencia/repositorios-de-agencias";
export type { AgenciasDb } from "./persistencia/esquema";
export type { Agencia } from "./persistencia/repositorio-de-agencias";
export type { Liquidacion } from "./persistencia/repositorio-de-liquidaciones";
export type { DependenciasDeAgencias, TxDeAgencias } from "./casos-de-uso/contrato";
export type { ErrorDeAgencias } from "./casos-de-uso/errores";
export { crearCasosDeUsoDeAgencias, type CasosDeUsoDeAgencias } from "./casos-de-uso/casos-de-uso";
export { DECLARACIONES as DECLARACIONES_DE_AGENCIAS } from "./casos-de-uso/declaraciones";
export { crearConsultasDeAgencias, type ConsultasDeAgencias } from "./consultas/consultas";
export { DECLARACIONES_DE_CONSULTAS_DE_AGENCIAS } from "./consultas/declaraciones";
