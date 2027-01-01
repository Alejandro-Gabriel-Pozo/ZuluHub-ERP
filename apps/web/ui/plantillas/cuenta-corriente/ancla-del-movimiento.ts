/** El ancla de la fila de un movimiento: la misma forma que arman los enlaces desde una factura. */
export const anclaDelMovimiento = (asientoId: string): string => `mov-${asientoId}`;

export const FORMA_DEL_ANCLA = /^#(mov-[0-9a-f-]{36})$/;
