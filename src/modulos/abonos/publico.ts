/** La entrada al módulo `abonos` (DEC-RES-193). Nace CERRADO (`en_desarrollo`, sin pantalla): las reglas de los meses, el alta y la baja (solo servidor). */
export {
  cobraElMes,
  mesDe,
  esMesDeAbono,
  ultimoMesAlDarDeBaja,
  vencimientoDeLaCuota,
  type VigenciaDeAbono,
} from "./dominio/meses";
export {
  crearRepositoriosDeAbonos,
  type RepositoriosDeAbonos,
} from "./persistencia/repositorios-de-abonos";
export type { AbonosDb } from "./persistencia/esquema";
export type { Abono } from "./persistencia/repositorio-de-abonos";
export type { DependenciasDeAbonos, TxDeAbonos } from "./casos-de-uso/contrato";
export type { ErrorDeAbonos } from "./casos-de-uso/errores";
export { crearCasosDeUsoDeAbonos, type CasosDeUsoDeAbonos } from "./casos-de-uso/casos-de-uso";
export { DECLARACIONES as DECLARACIONES_DE_ABONOS } from "./casos-de-uso/declaraciones";
export { crearCobroDeAbonos, type CobroDeAbonos } from "./casos-de-uso/cobro";
export { DECLARACIONES_DE_COBRO as DECLARACIONES_DE_COBRO_DE_ABONOS } from "./casos-de-uso/declaraciones-de-cobro";
export type { DependenciasDeCobroDeAbonos, TxDeCobroDeAbonos } from "./casos-de-uso/cobro";
export { liberarCobroDeTicketEnTx, type TxDeLiberarCobro } from "./casos-de-uso/liberar-cobro";
