import type { ClaseDeMovimiento } from "./estados";

/**
 * El nombre con que se muestra un movimiento de la sesión de caja (PR-CAJ-2, F-06): sale de su CLASE y, si es un egreso, de su ORIGEN. Es LA regla: la consulta de la lista la aplica y la pantalla solo le pone el
 * texto de catálogo a cada nombre. Vive junto a `estados.ts` y no en `dominio/` porque la nombra una consulta (regla `consultas-sin-dominio`, ADR-005); es pura: sin reloj, azar ni base.
 *
 * Los tres tipos de egreso: el pago a un proveedor (compras), la salida de dinero (con su categoría) y la devolución de un cobro. Un egreso sin origen identificable es un «egreso manual»: nunca se adivina el origen.
 * Previene que la lista muestre `EGRESO_MANUAL` (un código interno) para un pago a un proveedor, y que una devolución salga como «Salida de dinero» (el origen es el mismo en la auditoría: solo la fila de la devolución
 * la distingue).
 */
export const ORIGENES_DE_EGRESO = ["PAGO_A_PROVEEDOR", "SALIDA_DE_DINERO", "DEVOLUCION"] as const;
export type OrigenDeEgresoParaNombrar = (typeof ORIGENES_DE_EGRESO)[number];

/** Los nombres posibles de un movimiento. La pantalla tiene un texto aprobado para cada uno (una prueba compara las dos listas). */
export const NOMBRES_DE_MOVIMIENTO = [
  "FONDO_INICIAL",
  "COBRO",
  "ANULACION",
  "INGRESO_MANUAL",
  "AJUSTE",
  "EGRESO_MANUAL",
  "PAGO_A_PROVEEDOR",
  "SALIDA_DE_DINERO",
  "DEVOLUCION",
] as const;
export type NombreDeMovimiento = (typeof NOMBRES_DE_MOVIMIENTO)[number];

/** El nombre de cada clase que no es un egreso: tabla exhaustiva, una clase nueva en `estados.ts` no compila hasta que se le dé nombre. */
const NOMBRE_DE_LA_CLASE: Readonly<Record<ClaseDeMovimiento, NombreDeMovimiento>> = {
  FONDO_INICIAL: "FONDO_INICIAL",
  COBRO: "COBRO",
  INGRESO_MANUAL: "INGRESO_MANUAL",
  EGRESO_MANUAL: "EGRESO_MANUAL",
  AJUSTE: "AJUSTE",
  ANULACION: "ANULACION",
};

/** El nombre de cada origen de egreso: tabla exhaustiva, un origen nuevo no compila hasta que se le dé nombre. */
const NOMBRE_DEL_ORIGEN: Readonly<Record<OrigenDeEgresoParaNombrar, NombreDeMovimiento>> = {
  PAGO_A_PROVEEDOR: "PAGO_A_PROVEEDOR",
  SALIDA_DE_DINERO: "SALIDA_DE_DINERO",
  DEVOLUCION: "DEVOLUCION",
};

/**
 * El nombre de un movimiento. El origen solo cuenta en un egreso (`EGRESO_MANUAL`): en cualquier otra clase se ignora (un cobro o un ingreso no tienen origen de egreso). Sin origen, el egreso es «egreso manual».
 */
export function nombreDelMovimiento(
  clase: ClaseDeMovimiento,
  origenDelEgreso: OrigenDeEgresoParaNombrar | null,
): NombreDeMovimiento {
  if (clase === "EGRESO_MANUAL" && origenDelEgreso !== null) {
    return NOMBRE_DEL_ORIGEN[origenDelEgreso];
  }
  return NOMBRE_DE_LA_CLASE[clase];
}
