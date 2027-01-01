import "server-only";
/**
 * Las ofertas de botones de Reservas: «Tipos de habitación», «Habitaciones», «Bloqueos», «Armados», «Camas», «Cargar reserva» y «Reserva».
 */
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { ofertaDe, permisosDeLaPersona } from "./permisos-de-la-persona";

/** Qué pantallas de Reservas puede ver la persona (para las pestañas). */
export type PantallasVisiblesDeReservas = Readonly<{
  tipos: boolean;
  habitaciones: boolean;
  armados: boolean;
  camas: boolean;
  tarifas: boolean;
  cortesias: boolean;
  sinPrecio: boolean;
  cuentasAbiertas: boolean;
}>;

/** Qué botones de las pantallas de Reservas se ofrecen. Cambiar la capacidad cuelga de editar el tipo y cambiar de tipo, de editar la habitación (las mismas acciones que exige el caso de uso). */
export type OfertasDeReservas = Readonly<{
  editarTiposDeEmpresa: boolean;
  crearTipo: boolean;
  editarTipo: boolean;
  desactivarTipo: boolean;
  reactivarTipo: boolean;
  crearHabitacion: boolean;
  editarHabitacion: boolean;
  darDeBajaHabitacion: boolean;
  reactivarHabitacion: boolean;
  crearBloqueo: boolean;
  levantarBloqueo: boolean;
  crearArmado: boolean;
  editarArmado: boolean;
  desactivarArmado: boolean;
  reactivarArmado: boolean;
  crearCama: boolean;
  editarCama: boolean;
  desactivarCama: boolean;
  reactivarCama: boolean;
  /** «Cargar reserva»: el permiso de crear estadías (DEC-RES-039: cargar una reserva es cargar sus estadías). */
  crearReserva: boolean;
  /** «Reserva»: una oferta por acción de recepción (cada una con SU permiso). */
  registrarEntrada: boolean;
  registrarSalida: boolean;
  /** Volver a «sí» en «Permite cargar consumos a la habitación»; pasarlo a «no» va con `editarEstadia`. */
  habilitarConsumos: boolean;
  noSePresento: boolean;
  cancelarEstadia: boolean;
  deshacerEstadia: boolean;
  /** «Reserva»: «Crear cliente a partir de este huésped» pide editar la estadía (vincularla) Y crear un cliente (permiso de Clientes). */
  editarEstadia: boolean;
  crearCliente: boolean;
  /** Ver los clientes: sin él no hay «Vincular cliente» (la lista no se lee). */
  verClientes: boolean;
  editarCliente: boolean;
  verCuenta: boolean;
  /** «Reserva»: «Reprogramar» una habitación (DEC-RES-049). */
  reprogramarEstadia: boolean;
  /** «Tarifas»: una oferta por acción. */
  crearTarifa: boolean;
  editarTarifa: boolean;
  pausarTarifa: boolean;
  reactivarTarifa: boolean;
  /** «Reserva»: «Editar» y «Quitar» el precio de una noche, y «Copiar» a las que no tienen. */
  ajustarPrecio: boolean;
  copiarPrecio: boolean;
  darCortesia: boolean;
}>;

const NINGUNA: OfertasDeReservas = {
  editarTiposDeEmpresa: false,
  crearTipo: false,
  editarTipo: false,
  desactivarTipo: false,
  reactivarTipo: false,
  crearHabitacion: false,
  editarHabitacion: false,
  darDeBajaHabitacion: false,
  reactivarHabitacion: false,
  crearBloqueo: false,
  levantarBloqueo: false,
  crearArmado: false,
  editarArmado: false,
  desactivarArmado: false,
  reactivarArmado: false,
  crearCama: false,
  editarCama: false,
  desactivarCama: false,
  reactivarCama: false,
  crearReserva: false,
  registrarEntrada: false,
  registrarSalida: false,
  habilitarConsumos: false,
  noSePresento: false,
  cancelarEstadia: false,
  deshacerEstadia: false,
  editarEstadia: false,
  crearCliente: false,
  verClientes: false,
  editarCliente: false,
  verCuenta: false,
  reprogramarEstadia: false,
  crearTarifa: false,
  editarTarifa: false,
  pausarTarifa: false,
  reactivarTarifa: false,
  ajustarPrecio: false,
  copiarPrecio: false,
  darCortesia: false,
};

/**
 * Cada botón es la oferta de SU acción (`tipos_de_habitacion.*`, `habitaciones.*`) que el servidor calcula con `ofertaDe`: con el módulo en desarrollo (hoy), no activo, en solo lectura o
 * sin el rol, no. Si no se pudieron leer los permisos, todos `false` (cierra, no abre). Ocultar no es autorizar: la acción vuelve a pasar por el guard. Chequeo: `test/web/ofertas-de-reservas.test.ts`.
 */
export async function ofertasDeReservas(contexto: ContextoOperativo): Promise<OfertasDeReservas> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null) return NINGUNA;
  return {
    editarTiposDeEmpresa: ofertaDe("tipos_de_empresa.editar", permisos).permitida,
    crearTipo: ofertaDe("tipos_de_habitacion.crear", permisos).permitida,
    editarTipo: ofertaDe("tipos_de_habitacion.editar", permisos).permitida,
    desactivarTipo: ofertaDe("tipos_de_habitacion.desactivar", permisos).permitida,
    reactivarTipo: ofertaDe("tipos_de_habitacion.reactivar", permisos).permitida,
    crearHabitacion: ofertaDe("habitaciones.crear", permisos).permitida,
    editarHabitacion: ofertaDe("habitaciones.editar", permisos).permitida,
    darDeBajaHabitacion: ofertaDe("habitaciones.dar_de_baja", permisos).permitida,
    reactivarHabitacion: ofertaDe("habitaciones.reactivar", permisos).permitida,
    crearBloqueo: ofertaDe("bloqueos.crear", permisos).permitida,
    levantarBloqueo: ofertaDe("bloqueos.levantar", permisos).permitida,
    crearArmado: ofertaDe("armados.crear", permisos).permitida,
    editarArmado: ofertaDe("armados.editar", permisos).permitida,
    desactivarArmado: ofertaDe("armados.desactivar", permisos).permitida,
    reactivarArmado: ofertaDe("armados.reactivar", permisos).permitida,
    crearCama: ofertaDe("camas.crear", permisos).permitida,
    editarCama: ofertaDe("camas.editar", permisos).permitida,
    desactivarCama: ofertaDe("camas.desactivar", permisos).permitida,
    reactivarCama: ofertaDe("camas.reactivar", permisos).permitida,
    crearReserva: ofertaDe("estadias.crear", permisos).permitida,
    registrarEntrada: ofertaDe("estadias.registrar_entrada", permisos).permitida,
    registrarSalida: ofertaDe("estadias.registrar_salida", permisos).permitida,
    habilitarConsumos: ofertaDe("estadias.habilitar_consumos", permisos).permitida,
    noSePresento: ofertaDe("estadias.marcar_no_show", permisos).permitida,
    cancelarEstadia: ofertaDe("estadias.cancelar", permisos).permitida,
    deshacerEstadia: ofertaDe("estadias.deshacer", permisos).permitida,
    editarEstadia: ofertaDe("estadias.editar", permisos).permitida,
    crearCliente: ofertaDe("partes.crear", permisos).permitida,
    verClientes: ofertaDe("partes.ver", permisos).permitida,
    editarCliente: ofertaDe("partes.editar", permisos).permitida,
    verCuenta: ofertaDe("folios.ver", permisos).permitida,
    reprogramarEstadia: ofertaDe("estadias.reprogramar", permisos).permitida,
    crearTarifa: ofertaDe("tarifas.crear", permisos).permitida,
    editarTarifa: ofertaDe("tarifas.editar", permisos).permitida,
    pausarTarifa: ofertaDe("tarifas.pausar", permisos).permitida,
    reactivarTarifa: ofertaDe("tarifas.reactivar", permisos).permitida,
    ajustarPrecio: ofertaDe("estadias.ajustar_precio", permisos).permitida,
    copiarPrecio: ofertaDe("estadias.pactar_precio", permisos).permitida,
    darCortesia: ofertaDe("estadias.dar_cortesia", permisos).permitida,
  };
}

/**
 * Qué pestañas de Reservas se ofrecen: cada una sale solo si la persona tiene el `ver` de esa pantalla (con el módulo en desarrollo o sin permisos leídos, ninguna). Ayuda de navegación:
 * cada página vuelve a pasar por el guard de su consulta. Chequeo: `test/web/ofertas-de-reservas.test.ts`.
 */
export async function pantallasVisiblesDeReservas(
  contexto: ContextoOperativo,
): Promise<PantallasVisiblesDeReservas> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null)
    return {
      tipos: false,
      habitaciones: false,
      armados: false,
      camas: false,
      tarifas: false,
      cortesias: false,
      sinPrecio: false,
      cuentasAbiertas: false,
    };
  return {
    tipos: ofertaDe("tipos_de_habitacion.ver", permisos).permitida,
    habitaciones: ofertaDe("habitaciones.ver", permisos).permitida,
    armados: ofertaDe("armados.ver", permisos).permitida,
    camas: ofertaDe("camas.ver", permisos).permitida,
    tarifas: ofertaDe("tarifas.ver", permisos).permitida,
    cortesias: ofertaDe("estadias.dar_cortesia", permisos).permitida,
    sinPrecio: ofertaDe("estadias.pactar_precio", permisos).permitida,
    cuentasAbiertas: ofertaDe("folios.ver", permisos).permitida,
  };
}
