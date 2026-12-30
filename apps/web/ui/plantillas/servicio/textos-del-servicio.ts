import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaCivilDesdeTexto } from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";

/**
 * Los textos del servicio de la sucursal ya resueltos (`ventas.servicio.*`, cada uno con su fuente en `catalogo-ventas.ts`). Acá no se arma ningún texto nuevo: se eligen los aprobados y se reusan los de
 * ventas (el estado de un ticket, «Volver», «Total», el genérico). La fecha se escribe DD/MM/AAAA (`fechaParaMostrar`) a partir de la fecha de negocio, nunca del instante.
 */
export type TextosDelServicio = Readonly<{
  titulo: string;
  abrir: string;
  cerrar: string;
  abierto: string;
  cerrado: string;
  mesasAbiertas: string;
  mesasAbiertasSinLista: string;
  totalCobrado: string;
  abrio: string;
  cerro: string;
  vacio: string;
  vacioDeTickets: string;
  verMas: string;
  volver: string;
  noPermitido: string;
  /** Los estados de un ticket, con los mismos textos que «Tickets del día». */
  ticket: Readonly<{
    cobrado: string;
    anulado: string;
    cortesia: string;
    porCobrar: string;
    /** Con `{habitacion}` para el número. */
    cargadoALaHabitacion: string;
  }>;
}>;

export function textosDelServicio(): TextosDelServicio {
  return {
    titulo: texto({}, "ventas.servicio.titulo"),
    abrir: texto({}, "ventas.servicio.abrir"),
    cerrar: texto({}, "ventas.servicio.cerrar"),
    abierto: texto({}, "ventas.servicio.abierto"),
    cerrado: texto({}, "ventas.servicio.cerrado"),
    mesasAbiertas: texto({}, "ventas.servicio.mesas_abiertas"),
    mesasAbiertasSinLista: texto({}, "ventas.servicio.mesas_abiertas_sin_lista"),
    totalCobrado: texto({}, "ventas.servicio.total_cobrado"),
    abrio: texto({}, "ventas.servicio.abrio"),
    cerro: texto({}, "ventas.servicio.cerro"),
    vacio: texto({}, "ventas.servicio.vacio"),
    vacioDeTickets: texto({}, "ventas.tickets.vacio"),
    verMas: texto({}, "ventas.servicio.ver_mas"),
    volver: texto({}, "ventas.ticket.volver"),
    noPermitido: texto({}, "ventas.error.accion_no_permitida"),
    ticket: {
      cobrado: texto({}, "ventas.cobro.cobrado"),
      anulado: texto({}, "ventas.ticket.anulado"),
      cortesia: texto({}, "ventas.ticket.estado.cortesia"),
      porCobrar: texto({}, "ventas.ticket.estado.por_cobrar"),
      cargadoALaHabitacion: texto({}, "ventas.ticket.estado.cargado_a_la_habitacion", {
        habitacion: "{habitacion}",
      }),
    },
  };
}

/** «Servicio 2»: el rótulo de un servicio con su número. */
export function rotuloDelServicio(numero: number): string {
  return `${texto({}, "ventas.servicio.rotulo")} ${String(numero)}`;
}

/** «30/11/2026» a partir de la fecha de negocio (AAAA-MM-DD). Una fecha que no lo es lanza: nunca se muestra cruda. */
export function fechaDelServicioParaMostrar(fechaNegocio: string): string {
  const fecha = fechaCivilDesdeTexto(fechaNegocio);
  if (!fecha.ok) throw new RangeError("servicio: no es una fecha civil");
  return fechaParaMostrar(fecha.valor);
}
