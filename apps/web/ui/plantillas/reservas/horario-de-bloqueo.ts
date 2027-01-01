import { fechaDeReservas } from "./modelo-de-reservas";

/**
 * Los momentos de un bloqueo o de una reserva como texto civil de Argentina, `aaaa-mm-ddThh:mm`: se comparan como texto (Argentina es UTC-3 todo el año), sin reloj ni zona del aparato. Puro.
 */
export const momento = (fecha: string, hora: string | null): string =>
  `${fecha}T${hora === null || hora === "" ? "00:00" : hora}`;

/** «31/12/2026 10:00»; sin hora, solo la fecha. */
export const momentoParaMostrar = (fecha: string, hora: string | null): string =>
  hora === null || hora === "" ? fechaDeReservas(fecha) : `${fechaDeReservas(fecha)} ${hora}`;
