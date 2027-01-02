import { armarCancelarTurno, armarCrearTurno } from "./turnos";
import {
  armarAsignarProfesionalAlServicio,
  armarCambiarServicioDeTurno,
  armarCrearServicioDeTurno,
} from "./servicios-de-turno";
import {
  armarCambiarProfesional,
  armarCrearProfesional,
  armarVincularUsuarioDeProfesional,
} from "./profesionales";
import { armarCrearReservaDeMesa, armarEditarReservaDeMesa } from "./reservas-de-mesa";
import {
  armarCancelarReservaDeMesa,
  armarDeshacerReservaDeMesa,
  armarMarcarNoVinoReservaDeMesa,
} from "./reservas-de-mesa-estados";
import { armarConfigurarReservasDeMesa } from "./configuracion-de-reservas-de-mesa";
import { armarDeshacerCambioDeEstadia } from "./estadias-deshacer";
import { armarCrearBloqueo, armarLevantarBloqueo } from "./bloqueos";
import {
  armarCancelarEstadia,
  armarMarcarNoShow,
  armarRegistrarEntrada,
  armarRegistrarSalida,
} from "./estadias-ciclo";
import { armarReprogramarEstadia } from "./estadias-reprogramar";
import {
  armarDefinirArmadosDeLaHabitacion,
  armarDefinirCamasDelArmado,
} from "./armados-de-la-habitacion";
import {
  armarCrearArmado,
  armarDesactivarArmado,
  armarEditarArmado,
  armarReactivarArmado,
} from "./armados";
import { armarCrearCama, armarDesactivarCama, armarEditarCama, armarReactivarCama } from "./camas";
import { armarCrearEstadia, armarEditarEstadia } from "./estadias";
import { armarCambiarArmadoDeLaEstadia } from "./estadias-armado";
import { armarVincularEstadiaConCliente, armarVincularReservaConCliente } from "./estadias-cliente";
import { armarAbrirCuentaDeLaEstadia, armarPasarNochesALaCuenta } from "./cuenta";
import { armarNoPermitirConsumos, armarVolverAPermitirConsumos } from "./permiso-de-consumos";
import { armarCrearReserva } from "./reservas";
import { armarAjustarPrecio, armarPactarPrecio, armarQuitarRenglones } from "./precio";
import { armarCopiarPrecioPactado } from "./precio-copia";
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
import {
  armarCrearTipoDeEmpresa,
  armarDarDeBajaTipoDeEmpresa,
  armarEditarTipoDeEmpresa,
} from "./tipos-de-empresa";

import {
  armarCargarConsulta,
  armarDescartarConsulta,
  armarSeguirConsulta,
} from "./consultas-de-alojamiento";
import { armarCrearClienteDeConsulta } from "./cliente-de-consulta";
import { armarLiberarRetencion, armarRetenerHabitacion } from "./retencion-de-consulta";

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
    crearTipoDeEmpresa: armarCrearTipoDeEmpresa(dependencias),
    editarTipoDeEmpresa: armarEditarTipoDeEmpresa(dependencias),
    darDeBajaTipoDeEmpresa: armarDarDeBajaTipoDeEmpresa(dependencias),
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
    deshacerCambioDeEstadia: armarDeshacerCambioDeEstadia(dependencias),
    noPermitirConsumos: armarNoPermitirConsumos(dependencias),
    volverAPermitirConsumos: armarVolverAPermitirConsumos(dependencias),
    cancelarEstadia: armarCancelarEstadia(dependencias),
    marcarNoShow: armarMarcarNoShow(dependencias),
    crearReserva: armarCrearReserva(dependencias),
    cargarConsulta: armarCargarConsulta(dependencias),
    seguirConsulta: armarSeguirConsulta(dependencias),
    descartarConsulta: armarDescartarConsulta(dependencias),
    crearClienteDeConsulta: armarCrearClienteDeConsulta(dependencias),
    retenerHabitacion: armarRetenerHabitacion(dependencias),
    liberarRetencion: armarLiberarRetencion(dependencias),
    crearTurno: armarCrearTurno(dependencias),
    cancelarTurno: armarCancelarTurno(dependencias),
    crearServicioDeTurno: armarCrearServicioDeTurno(dependencias),
    cambiarServicioDeTurno: armarCambiarServicioDeTurno(dependencias),
    asignarProfesionalAlServicio: armarAsignarProfesionalAlServicio(dependencias),
    crearProfesional: armarCrearProfesional(dependencias),
    cambiarProfesional: armarCambiarProfesional(dependencias),
    vincularUsuarioDeProfesional: armarVincularUsuarioDeProfesional(dependencias),
    crearReservaDeMesa: armarCrearReservaDeMesa(dependencias),
    editarReservaDeMesa: armarEditarReservaDeMesa(dependencias),
    cancelarReservaDeMesa: armarCancelarReservaDeMesa(dependencias),
    marcarNoVinoReservaDeMesa: armarMarcarNoVinoReservaDeMesa(dependencias),
    deshacerReservaDeMesa: armarDeshacerReservaDeMesa(dependencias),
    configurarReservasDeMesa: armarConfigurarReservasDeMesa(dependencias),
    crearArmado: armarCrearArmado(dependencias),
    editarArmado: armarEditarArmado(dependencias),
    desactivarArmado: armarDesactivarArmado(dependencias),
    reactivarArmado: armarReactivarArmado(dependencias),
    crearCama: armarCrearCama(dependencias),
    editarCama: armarEditarCama(dependencias),
    desactivarCama: armarDesactivarCama(dependencias),
    reactivarCama: armarReactivarCama(dependencias),
    definirCamasDelArmado: armarDefinirCamasDelArmado(dependencias),
    definirArmadosDeLaHabitacion: armarDefinirArmadosDeLaHabitacion(dependencias),
    cambiarArmadoDeLaEstadia: armarCambiarArmadoDeLaEstadia(dependencias),
    vincularEstadiaConCliente: armarVincularEstadiaConCliente(dependencias),
    vincularReservaConCliente: armarVincularReservaConCliente(dependencias),
    pactarPrecio: armarPactarPrecio(dependencias),
    copiarPrecioPactado: armarCopiarPrecioPactado(dependencias),
    ajustarPrecio: armarAjustarPrecio(dependencias),
    quitarRenglones: armarQuitarRenglones(dependencias),
    abrirCuentaDeLaEstadia: armarAbrirCuentaDeLaEstadia(dependencias),
    pasarNochesALaCuenta: armarPasarNochesALaCuenta(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeReservas = ReturnType<typeof crearCasosDeUsoDeReservas>;
