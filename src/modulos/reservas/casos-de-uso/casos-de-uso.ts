import { armarCrearBloqueo, armarLevantarBloqueo } from "./bloqueos";
import {
  armarCancelarEstadia,
  armarMarcarNoShow,
  armarRegistrarEntrada,
  armarRegistrarSalida,
  armarReprogramarEstadia,
} from "./estadias-ciclo";
import { armarCrearEstadia, armarEditarEstadia } from "./estadias";
import type { DependenciasDeReservas } from "./contrato";
import type { DECLARACIONES } from "./declaraciones";
import { armarCrearHabitacion, armarEditarHabitacion } from "./habitaciones";
import {
  armarDarDeBajaHabitacion,
  armarMoverHabitacionDeTipo,
  armarReactivarHabitacion,
} from "./habitaciones-con-fecha";
import { armarDesactivarTipoDeHabitacion, armarReactivarTipoDeHabitacion } from "./estado-del-tipo";
import {
  armarCambiarCapacidadDelTipo,
  armarCrearTipoDeHabitacion,
  armarEditarTipoDeHabitacion,
} from "./tipos-de-habitacion";

/**
 * Los casos de uso de los tipos de habitación, las habitaciones, los bloqueos y las estadías, listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que declara
 * `DECLARACIONES` (qué acción exige cada uno y cómo se repite): uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeReservas(dependencias: DependenciasDeReservas) {
  return {
    crearTipoDeHabitacion: armarCrearTipoDeHabitacion(dependencias),
    editarTipoDeHabitacion: armarEditarTipoDeHabitacion(dependencias),
    cambiarCapacidadDelTipo: armarCambiarCapacidadDelTipo(dependencias),
    desactivarTipoDeHabitacion: armarDesactivarTipoDeHabitacion(dependencias),
    reactivarTipoDeHabitacion: armarReactivarTipoDeHabitacion(dependencias),
    crearHabitacion: armarCrearHabitacion(dependencias),
    editarHabitacion: armarEditarHabitacion(dependencias),
    moverHabitacionDeTipo: armarMoverHabitacionDeTipo(dependencias),
    darDeBajaHabitacion: armarDarDeBajaHabitacion(dependencias),
    reactivarHabitacion: armarReactivarHabitacion(dependencias),
    crearBloqueo: armarCrearBloqueo(dependencias),
    levantarBloqueo: armarLevantarBloqueo(dependencias),
    crearEstadia: armarCrearEstadia(dependencias),
    editarEstadia: armarEditarEstadia(dependencias),
    reprogramarEstadia: armarReprogramarEstadia(dependencias),
    registrarEntrada: armarRegistrarEntrada(dependencias),
    registrarSalida: armarRegistrarSalida(dependencias),
    cancelarEstadia: armarCancelarEstadia(dependencias),
    marcarNoShow: armarMarcarNoShow(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeReservas = ReturnType<typeof crearCasosDeUsoDeReservas>;
