/**
 * La entrada al módulo `reservas`: los tipos de habitación y las habitaciones de cada sucursal (PR-1) y sus bloqueos; las tarifas, la disponibilidad y las estadías llegan en tramos siguientes.
 * Entre módulos se entra SOLO por acá. El módulo nace `en_desarrollo` (sin permisos para nadie hasta que se abra). No escribe lógica de dinero: el cobro y la facturación son de sus
 * módulos (regla del dueño, «cada proceso llama a su módulo»).
 */
export {
  crearRepositoriosDeReservas,
  type RepositoriosDeReservas,
} from "./persistencia/repositorios-de-reservas";
export { ERRORES_DE_RESERVAS_POR_RESTRICCION } from "./persistencia/errores-por-restriccion";
export type { ReservasDb } from "./persistencia/esquema";
export type { DependenciasDeReservas, TxDeReservas } from "./casos-de-uso/contrato";
export type { ErrorDeReservas } from "./casos-de-uso/errores";
export { crearCasosDeUsoDeReservas, type CasosDeUsoDeReservas } from "./casos-de-uso/casos-de-uso";
export { DECLARACIONES as DECLARACIONES_DE_RESERVAS } from "./casos-de-uso/declaraciones";
export { crearConsultasDeReservas, type ConsultasDeReservas } from "./consultas/listas";
export { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS } from "./consultas/declaraciones";
export type { BloqueoParaLaLista, EntradaDeLaListaDeBloqueos } from "./consultas/bloqueos";
export type {
  EntradaDeLaListaDeHabitaciones,
  EntradaDeLaListaDeTipos,
  HabitacionParaLaLista,
  TipoParaLaLista,
} from "./consultas/listas";
export type {
  DisponibilidadParaLaPantalla,
  EntradaDeLaDisponibilidad,
  HabitacionDelTipo,
  TipoConCupo,
} from "./consultas/disponibilidad";
export {
  MAXIMO_DE_NOCHES_DE_LA_DISPONIBILIDAD,
  type CupoDeLaNoche,
  type EstadoDeLaNoche,
} from "./dominio/disponibilidad";
export type { Bloqueo, BloqueoDeLaLista } from "./persistencia/repositorio-de-bloqueos";
export type { Habitacion, TipoDeLaHabitacion } from "./persistencia/repositorio-de-habitaciones";
export type { CapacidadVigente, TipoDeHabitacion } from "./persistencia/repositorio-de-tipos";
export {
  ENCUADRES_DE_TIPO,
  HORA_DE_ENTRADA_POR_DEFECTO,
  HORA_DE_SALIDA_POR_DEFECTO,
  LIMITES_DE_LA_CAPACIDAD,
  type Capacidad,
  type EncuadreDeTipo,
} from "./dominio/habitaciones";
