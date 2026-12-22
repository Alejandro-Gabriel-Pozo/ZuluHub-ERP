import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";

/**
 * Los estados de un presupuesto y sus transiciones. La base los impone con un disparador (0216); acá están para que el caso de uso y la pantalla los sepan sin preguntarle, y una prueba compara las
 * dos listas. VENCIDO no es un estado: se deriva de la fecha (un presupuesto no cambia solo, sin un trabajo nocturno que pueda fallar).
 */
export const ESTADOS_DE_PRESUPUESTO = [
  "BORRADOR",
  "ENVIADO",
  "ACEPTADO",
  "RECHAZADO",
  "ANULADO",
] as const;

export type EstadoDePresupuesto = (typeof ESTADOS_DE_PRESUPUESTO)[number];

/** RECHAZADO y ANULADO son finales: no salen de ahí. */
const SIGUIENTES: Readonly<Record<EstadoDePresupuesto, readonly EstadoDePresupuesto[]>> = {
  BORRADOR: ["ENVIADO", "ANULADO"],
  ENVIADO: ["ACEPTADO", "RECHAZADO", "ANULADO"],
  ACEPTADO: ["ANULADO"],
  RECHAZADO: [],
  ANULADO: [],
};

export const puedePasarA = (desde: EstadoDePresupuesto, hasta: EstadoDePresupuesto): boolean =>
  SIGUIENTES[desde].includes(hasta);

/** Solo un borrador se edita; enviado, se hace otro que lo reemplace. */
export const sePuedeEditar = (estado: EstadoDePresupuesto): boolean => estado === "BORRADOR";

/**
 * Vencido: se envió y su último día de validez ya pasó (`validezHasta` es el último día que vale, en el calendario de Argentina; `hoy` también). Aceptar uno vencido se permite con confirmación
 * (SUPUESTO (DEC-VEN-117)): esta función solo avisa.
 */
export const estaVencido = (
  estado: EstadoDePresupuesto,
  validezHasta: FechaCivil,
  hoy: FechaCivil,
): boolean => estado === "ENVIADO" && validezHasta < hoy;
