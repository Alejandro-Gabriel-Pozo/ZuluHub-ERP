import type { ClaveDeTexto } from "./catalogo";

/**
 * El texto de cada nombre de movimiento (PR-CAJ-2, F-06): la clave de la tabla es el código que decide el servidor (`nombreDelMovimiento`, `src/modulos/caja/nombre-del-movimiento.ts`) y una prueba
 * (`test/web/nombres-de-movimiento.test.ts`) compara esta tabla con la lista cerrada del dominio: un nombre nuevo sin su texto no pasa. «Salida de dinero» reusa la clave de su pantalla. La usan la lista de la caja y el Excel de la caja del día: una regla, un lugar.
 */
export const TEXTO_DEL_NOMBRE_DE_MOVIMIENTO = {
  FONDO_INICIAL: "caja.movimiento.fondo_inicial",
  COBRO: "caja.movimiento.cobro",
  ANULACION: "caja.movimiento.anulacion",
  INGRESO_MANUAL: "caja.movimiento.ingreso_manual",
  AJUSTE: "caja.movimiento.ajuste",
  EGRESO_MANUAL: "caja.movimiento.egreso_manual",
  PAGO_A_PROVEEDOR: "caja.movimiento.pago_a_proveedor",
  SALIDA_DE_DINERO: "caja.salida.titulo",
  DEVOLUCION: "caja.movimiento.devolucion",
  REINTEGRO_DE_PROVEEDOR: "compras.cuenta.reintegro_del_proveedor",
  ANULACION_DE_PAGO_A_PROVEEDOR: "caja.movimiento.anulacion_de_pago_a_proveedor",
  INGRESO_DE_DINERO: "caja.ingreso.titulo",
} as const satisfies Readonly<Record<string, ClaveDeTexto>>;
