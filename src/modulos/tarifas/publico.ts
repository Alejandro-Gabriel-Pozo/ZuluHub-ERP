/**
 * La entrada al módulo `tarifas` (T2 de Reservas, PR-R8; D-32: módulo propio interno, sin plan comercial: sus acciones son del módulo «Reservas»). Guarda la lista de precios del hotel
 * (tarifas, períodos, valores, reglas por día y feriado) y COTIZA de forma pura; no escribe en ninguna reserva ni mueve plata: la reserva copia el precio de cada noche (tramo T3). Entre
 * módulos se entra SOLO por acá. No importa `reservas`: el tipo de habitación lo referencia la base por clave foránea compuesta.
 */
export {
  crearRepositoriosDeTarifas,
  type RepositoriosDeTarifas,
} from "./persistencia/repositorios-de-tarifas";
export { ERRORES_DE_TARIFAS_POR_RESTRICCION } from "./persistencia/errores-por-restriccion";
export type { TarifasDb } from "./persistencia/esquema";
export type {
  AsignacionDeTipo,
  DependenciasDeTarifas,
  TiposPorSucursal,
  TxDeTarifas,
} from "./casos-de-uso/contrato";
export type { ErrorDeTarifas } from "./casos-de-uso/errores";
export { crearCasosDeUsoDeTarifas, type CasosDeUsoDeTarifas } from "./casos-de-uso/casos-de-uso";
export { DECLARACIONES as DECLARACIONES_DE_TARIFAS } from "./casos-de-uso/declaraciones";
export { crearConsultasDeTarifas, type ConsultasDeTarifas } from "./consultas/consultas";
export { DECLARACIONES_DE_CONSULTAS_DE_TARIFAS } from "./consultas/declaraciones";
export { cotizarEnTx, type EntradaDeCotizar, type ResultadoDeCotizar } from "./consultas/consultas";
export type { ClaveDeOcupacion, ClaveDeRenglon, CobroDeConcepto } from "./dominio/cotizar";
export { MAXIMO_DE_SUCURSALES_VINCULADAS } from "./casos-de-uso/vinculos";
export { MAXIMO_DE_VALORES_POR_CARGA } from "./casos-de-uso/valores";
export {
  casillasDe,
  claveDeCasilla,
  tiposSinPrecio,
  type CasillaDePrecio,
  type TipoParaTarifar,
  type ValorDeCasilla,
} from "./dominio/grilla";
