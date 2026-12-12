/**
 * Las reglas puras de los armados y las camas (Reservas; migración 0175). Cada límite vive acá una vez y la base lo repite (`armado_plazas_ck`); `reservas-armados-migracion.test.ts`
 * compara los dos. Sin reloj, sin azar y sin I/O.
 */

/** Cuántas plazas puede tener un armado (el mismo `CHECK` de la base). */
export const PLAZAS_DE_UN_ARMADO = { minimo: 1, maximo: 99 } as const;
