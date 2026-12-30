/** Entrada pública del módulo «Para revisar» (ADR-001): lectura sobre la auditoría. */
export {
  crearConsultasDeRevision,
  FILAS_POR_PAGINA,
  type ConsultasDeRevision,
  type EntradaDeParaRevisar,
  type PaginaParaRevisar,
} from "./consultas/consultas";
export type {
  DependenciasDeConsultasDeRevision,
  TxDeConsultasDeRevision,
} from "./consultas/contrato";
export { DECLARACIONES_DE_CONSULTAS } from "./consultas/declaraciones";
export {
  crearLecturasParaRevisar,
  TIPO_DE_CADA_CONTROL,
  TIPOS_PARA_REVISAR,
  type ExcepcionParaRevisar,
  type LecturasParaRevisar,
  type TipoParaRevisar,
} from "./persistencia/lecturas-para-revisar";
export {
  armarMarcarRevisada,
  type DependenciasDeRevision,
  type EntradaDeMarcarRevisada,
  type TxDeRevision,
} from "./casos-de-uso/marcar-revisada";
export { DECLARACIONES_DE_REVISION } from "./casos-de-uso/declaraciones";
export {
  crearRepositorioDeRevisiones,
  type RepositorioDeRevisiones,
} from "./persistencia/repositorio-de-revisiones";
