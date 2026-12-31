import type { ClaseDeMovimiento } from "./estados";

/**
 * El nombre con que se muestra un movimiento de la sesión de caja (PR-CAJ-2, F-06): sale de su CLASE y, si es un egreso, de su ORIGEN. Es LA regla: la consulta de la lista la aplica y la pantalla solo le pone el
 * texto de catálogo a cada nombre. Vive junto a `estados.ts` y no en `dominio/` porque la nombra una consulta (regla `consultas-sin-dominio`, ADR-005); es pura: sin reloj, azar ni base.
 *
 * Un ingreso por el reintegro de un proveedor también se nombra por su origen. Los tres tipos de egreso: el pago a un proveedor (compras), la salida de dinero (con su categoría) y la devolución de un cobro. Un egreso sin origen identificable es un «egreso manual»: nunca se adivina el origen.
 * Previene que la lista muestre `EGRESO_MANUAL` (un código interno) para un pago a un proveedor, y que una devolución salga como «Salida de dinero» (el origen es el mismo en la auditoría: solo la fila de la devolución
 * la distingue).
 */
export const ORIGENES_DE_EGRESO = ["PAGO_A_PROVEEDOR", "SALIDA_DE_DINERO", "DEVOLUCION"] as const;
export type OrigenDeEgresoParaNombrar = (typeof ORIGENES_DE_EGRESO)[number];

/** Los orígenes de un INGRESO que la lista sabe nombrar: la plata que devuelve un proveedor (reintegro en efectivo, Compras CP-4b; el nombre del origen es el de `OrigenDeIngreso` de caja). */
export const ORIGENES_DE_INGRESO = [
  "REINTEGRO_DE_PROVEEDOR",
  "ANULACION_DE_PAGO_A_PROVEEDOR",
] as const;
export type OrigenDeIngresoParaNombrar = (typeof ORIGENES_DE_INGRESO)[number];

/** El cobro que nace de un ingreso de dinero sin ticket (DEC-CAJ-136): se nombra por su origen, no «Cobro». */
export const ORIGENES_DE_COBRO = ["INGRESO_DE_DINERO"] as const;
export type OrigenDeCobroParaNombrar = (typeof ORIGENES_DE_COBRO)[number];

export type OrigenParaNombrar =
  OrigenDeEgresoParaNombrar | OrigenDeIngresoParaNombrar | OrigenDeCobroParaNombrar;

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
  "REINTEGRO_DE_PROVEEDOR",
  "ANULACION_DE_PAGO_A_PROVEEDOR",
  "INGRESO_DE_DINERO",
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
const NOMBRE_DEL_ORIGEN_DE_EGRESO: Readonly<Record<OrigenDeEgresoParaNombrar, NombreDeMovimiento>> =
  {
    PAGO_A_PROVEEDOR: "PAGO_A_PROVEEDOR",
    SALIDA_DE_DINERO: "SALIDA_DE_DINERO",
    DEVOLUCION: "DEVOLUCION",
  };

/** El nombre de cada origen de ingreso: tabla exhaustiva, igual que la de egresos. */
const NOMBRE_DEL_ORIGEN_DE_INGRESO: Readonly<
  Record<OrigenDeIngresoParaNombrar, NombreDeMovimiento>
> = {
  REINTEGRO_DE_PROVEEDOR: "REINTEGRO_DE_PROVEEDOR",
  ANULACION_DE_PAGO_A_PROVEEDOR: "ANULACION_DE_PAGO_A_PROVEEDOR",
};

function esOrigenDeCobro(origen: OrigenParaNombrar): origen is OrigenDeCobroParaNombrar {
  return (ORIGENES_DE_COBRO as readonly string[]).includes(origen);
}

function esOrigenDeIngreso(origen: OrigenParaNombrar): origen is OrigenDeIngresoParaNombrar {
  return (ORIGENES_DE_INGRESO as readonly string[]).includes(origen);
}

/**
 * El nombre de un movimiento. El origen solo cuenta si corresponde al sentido de la clase: uno de egreso en un `EGRESO_MANUAL`, uno de ingreso en un `INGRESO_MANUAL`; cualquier otra combinación se ignora (un cobro solo se nombra por el origen de un ingreso de dinero, y un egreso no toma el de un ingreso). Sin origen, el movimiento manual se nombra por su clase («egreso manual», «ingreso manual»).
 */
export function nombreDelMovimiento(
  clase: ClaseDeMovimiento,
  origen: OrigenParaNombrar | null,
): NombreDeMovimiento {
  if (origen !== null) {
    if (clase === "COBRO" && esOrigenDeCobro(origen)) {
      return origen;
    }
    if (clase === "EGRESO_MANUAL" && !esOrigenDeIngreso(origen) && !esOrigenDeCobro(origen)) {
      return NOMBRE_DEL_ORIGEN_DE_EGRESO[origen];
    }
    if (clase === "INGRESO_MANUAL" && esOrigenDeIngreso(origen)) {
      return NOMBRE_DEL_ORIGEN_DE_INGRESO[origen];
    }
  }
  return NOMBRE_DE_LA_CLASE[clase];
}
