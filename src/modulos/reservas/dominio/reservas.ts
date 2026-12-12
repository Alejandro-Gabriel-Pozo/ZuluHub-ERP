/**
 * Las reglas puras de la reserva (cabecera de «una sola reserva», 0176). Sin reloj, sin azar y sin I/O.
 */

/**
 * Cuántas habitaciones lleva una reserva. SUPUESTO (DEC-RES-039): tope de 20 (un grupo grande de un hotel chico); es un límite de la aplicación, no de la base: se sube sin migración.
 */
export const HABITACIONES_DE_UNA_RESERVA = { minimo: 1, maximo: 20 } as const;
