import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";

/**
 * Los estados de un presupuesto y sus transiciones. La base los impone con un disparador (0218); acá están para que el caso de uso y la pantalla los sepan sin preguntarle, y una prueba compara las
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
  // Se puede registrar la respuesta sin haberlo firmado ni enviado (dueño: «se puede aceptar sin firmar»; DEC-VEN-130, 0236).
  BORRADOR: ["ENVIADO", "ACEPTADO", "RECHAZADO", "ANULADO"],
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
 * Vencido: se envió y su último día de validez ya pasó (`validezHasta` es el último día que vale, en el calendario de Argentina; `hoy` también). Aceptar uno vencido pide confirmarlo y queda
 * registrado (DEC-VEN-125).
 */
export const estaVencido = (
  estado: EstadoDePresupuesto,
  validezHasta: FechaCivil,
  hoy: FechaCivil,
): boolean => estado === "ENVIADO" && validezPasada(validezHasta, hoy);

/** Si ya pasó su último día de validez, se haya enviado o no: aceptarlo así pide confirmar. */
export const validezPasada = (validezHasta: FechaCivil, hoy: FechaCivil): boolean =>
  validezHasta < hoy;
