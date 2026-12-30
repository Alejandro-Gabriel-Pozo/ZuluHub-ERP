"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  cambiarElEstadoDeLaCama,
  cambiarElEstadoDelArmado,
  darDeAltaElArmado,
  darDeAltaLaCama,
  guardarElArmado,
  guardarLaCama,
} from "../../../servidor/armados-de-reservas";
import {
  avisarSiElHuespedYaSeAlojo,
  bloquearLaHabitacionDeReservas,
  cambiarDeHabitacionDeReservas,
  cambiarElEstadoDelTipo,
  cambiarElTipoDeLaHabitacion,
  cambiarLaCapacidadDelTipo,
  darDeAltaElTipo,
  darDeAltaLaHabitacion,
  crearLaReservaDeReservas,
  darDeBajaLaHabitacionDeReservas,
  definirLosArmadosDeLaHabitacionDeReservas,
  guardarElTipo,
  guardarLaHabitacion,
  levantarElBloqueoDeReservas,
  reactivarLaHabitacionDeReservas,
} from "../../../servidor/reservas";
import {
  darDeAltaElTipoDeEmpresa,
  guardarElTipoDeEmpresa,
  quitarElTipoDeEmpresa,
} from "../../../servidor/tipos-de-empresa-de-reservas";
import {
  cambiarElProductoDeLaHabitacionDeLaReserva,
  cancelarLaEstadia,
  editarLaHabitacionDeLaReserva,
  reprogramarLaHabitacionDeLaReserva,
  vincularLaHabitacionConElCliente,
  marcarElNoShowDeLaEstadia,
  cambiarElPermisoDeConsumosDeLaEstadia,
  registrarLaEntradaDeLaEstadia,
  registrarLaSalidaDeLaEstadia,
  vincularLaReservaConElClienteDeReservas,
} from "../../../servidor/reserva-de-reservas";

// Las acciones de servidor de «Tipos de habitación», «Habitaciones», «Bloqueos», «Armados», «Camas», «Cargar reserva» y «Reserva» (Reservas), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero
// de este archivo, así que lo que hacen vive en `servidor/reservas.ts` y `servidor/armados-de-reservas.ts`. Reciben el estado anterior que pasa `useActionState`. La clave de creación, el tipo o la habitación y la versión que se vio se
// ligan con `.bind` al armar la página: Next los cifra, no viajan en un campo. La empresa, la persona y la sucursal no viajan: las decide el servidor.

export async function crearTipoDeEmpresaAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElTipoDeEmpresa(claveDeCreacion, datos);
}

export async function editarTipoDeEmpresaAccion(
  tipoDeEmpresaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarElTipoDeEmpresa(tipoDeEmpresaId, versionEsperada, datos);
}

export async function darDeBajaTipoDeEmpresaAccion(
  tipoDeEmpresaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return quitarElTipoDeEmpresa(tipoDeEmpresaId, versionEsperada);
}

export async function crearTipoAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElTipo(claveDeCreacion, datos);
}

export async function editarTipoAccion(
  tipoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarElTipo(tipoId, versionEsperada, datos);
}

export async function cambiarCapacidadAccion(
  claveDeCreacion: string,
  tipoId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarLaCapacidadDelTipo(claveDeCreacion, tipoId, datos);
}

export async function desactivarTipoAccion(
  tipoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElEstadoDelTipo(tipoId, versionEsperada, false);
}

export async function reactivarTipoAccion(
  tipoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElEstadoDelTipo(tipoId, versionEsperada, true);
}

export async function crearHabitacionAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaLaHabitacion(claveDeCreacion, datos);
}

export async function editarHabitacionAccion(
  habitacionId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarLaHabitacion(habitacionId, versionEsperada, datos);
}

export async function cambiarTipoDeHabitacionAccion(
  claveDeCreacion: string,
  habitacionId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElTipoDeLaHabitacion(claveDeCreacion, habitacionId, datos);
}

export async function darDeBajaHabitacionAccion(
  habitacionId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeBajaLaHabitacionDeReservas(habitacionId, versionEsperada, datos);
}

export async function reactivarHabitacionAccion(
  habitacionId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return reactivarLaHabitacionDeReservas(habitacionId, versionEsperada);
}

export async function crearBloqueoAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return bloquearLaHabitacionDeReservas(claveDeCreacion, datos);
}

export async function levantarBloqueoAccion(
  bloqueoId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return levantarElBloqueoDeReservas(bloqueoId);
}

export async function cambiarDeHabitacionAccion(
  estadiaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarDeHabitacionDeReservas(estadiaId, versionEsperada, datos);
}

export async function crearArmadoAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElArmado(claveDeCreacion, datos);
}

export async function editarArmadoAccion(
  armadoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarElArmado(armadoId, versionEsperada, datos);
}

/** `activo` es el estado que se quiere (lo liga la página según lo que vio), no un alternar: repetir es inocuo. */
export async function cambiarEstadoDelArmadoAccion(
  armadoId: string,
  versionEsperada: number,
  activo: boolean,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElEstadoDelArmado(armadoId, versionEsperada, activo);
}

export async function crearCamaAccion(
  claveDeCreacion: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaLaCama(claveDeCreacion, datos);
}

export async function editarCamaAccion(
  camaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarLaCama(camaId, versionEsperada, datos);
}

/** `activa` es el estado que se quiere, no un alternar. */
export async function cambiarEstadoDeLaCamaAccion(
  camaId: string,
  versionEsperada: number,
  activa: boolean,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElEstadoDeLaCama(camaId, versionEsperada, activa);
}

export async function definirArmadosDeLaHabitacionAccion(
  habitacionId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return definirLosArmadosDeLaHabitacionDeReservas(habitacionId, datos);
}

/** Los ids de la reserva y de cada estadía los fija la página (`.bind`): un doble clic o un reintento son UNA reserva. */
export async function crearReservaAccion(
  reservaId: string,
  estadiaIds: readonly string[],
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return crearLaReservaDeReservas(reservaId, estadiaIds, datos);
}

/** El aviso de «Cargar reserva» (DEC-RES-045): lo que el operador escribió en el documento, el teléfono y el correo; un sí o un no. La empresa y la sucursal no viajan: las decide el servidor. */
export async function huespedYaSeAlojoAccion(datos: {
  documentoTipo: string;
  documentoNumero: string;
  telefono: string;
  email: string;
}): Promise<boolean> {
  return avisarSiElHuespedYaSeAlojo({
    documentoTipo: String(datos.documentoTipo),
    documentoNumero: String(datos.documentoNumero),
    telefono: String(datos.telefono),
    email: String(datos.email),
  });
}

/** Las cuatro acciones de cada habitación de «Reserva»: la estadía la liga la página con `.bind`, así que repetirlas es inocuo (el caso de uso devuelve lo ya hecho). */
export async function registrarEntradaAccion(
  estadiaId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return registrarLaEntradaDeLaEstadia(estadiaId);
}

export async function registrarSalidaAccion(
  estadiaId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return registrarLaSalidaDeLaEstadia(estadiaId);
}

/** El «sí o no» de cargar consumos a la habitación; cada sentido pide su permiso en el servidor. */
export async function noPermitirConsumosAccion(
  estadiaId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElPermisoDeConsumosDeLaEstadia(estadiaId, false);
}

export async function volverAPermitirConsumosAccion(
  estadiaId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElPermisoDeConsumosDeLaEstadia(estadiaId, true);
}

export async function marcarNoShowAccion(
  estadiaId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return marcarElNoShowDeLaEstadia(estadiaId);
}

/** Cancela una habitación con el motivo que escribió la persona (solo ese campo se lee). */
export async function cancelarEstadiaAccion(
  estadiaId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cancelarLaEstadia(estadiaId, datos);
}

/** Vincula la reserva con el cliente que se acaba de crear (la página de vuelta de Clientes): los dos ids llegan ligados por la página con `.bind`; repetirla es inocuo. */
export async function vincularReservaConClienteAccion(
  reservaId: string,
  parteId: string,
): Promise<ResultadoDeAccion> {
  return vincularLaReservaConElClienteDeReservas(reservaId, parteId);
}

/** Modificar una habitación de «Reserva» (DEC-RES-049): la estadía y la versión que se vio las liga la página con `.bind`; repetir el envío es inocuo (lo mismo es `yaEstaba`; otra cosa con la versión vieja se rechaza). */
export async function editarHabitacionDeLaReservaAccion(
  estadiaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return editarLaHabitacionDeLaReserva(estadiaId, versionEsperada, datos);
}

export async function reprogramarHabitacionDeLaReservaAccion(
  estadiaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return reprogramarLaHabitacionDeLaReserva(estadiaId, versionEsperada, datos);
}

export async function cambiarProductoDeLaHabitacionAccion(
  estadiaId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarElProductoDeLaHabitacionDeLaReserva(estadiaId, versionEsperada, datos);
}

/** Vincula UNA habitación con el cliente elegido (solo se lee ese campo); repetir el mismo vínculo es inocuo. */
/** «Vincular cliente» con la ficha que ya tiene el documento del titular: la reserva y la ficha las liga la página. */
export async function vincularFichaDelTitularAccion(
  reservaId: string,
  parteId: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return vincularLaReservaConElClienteDeReservas(reservaId, parteId);
}

export async function vincularHabitacionConClienteAccion(
  estadiaId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return vincularLaHabitacionConElCliente(estadiaId, datos);
}
