import type { Importe } from "../../primitivas/dinero/importe";

/**
 * Si la plata de un cobro sigue ahí. LA regla de «este cobro quedó sin efecto», una sola para «Corregir medio» y para la lista «Cobros» del cierre. Un cobro pierde efecto por una anulación espejo de su
 * movimiento o porque lo cobrado de su origen (la cobranza de un ticket o un ingreso de dinero) se devolvió con un egreso vigente; la anulación de un ticket cobrado devuelve por ese mismo camino.
 * Con una devolución parcial no se sabe qué cobro de la cobranza se devolvió: ninguno se puede mover de medio.
 * Vive junto a `estados.ts` y no en `dominio/` porque la usa una consulta (regla `consultas-sin-dominio`, ADR-005); es pura.
 * Previene: trasladar en la conciliación a otro medio plata que ya no está.
 */
export type EfectoDelCobro = "VIGENTE" | "CON_DEVOLUCION" | "SIN_EFECTO";

export type HechosDelCobro = Readonly<{
  /** El movimiento del cobro tiene su anulación espejo. */
  anulado: boolean;
  /** Σ de las devoluciones vigentes del origen del cobro. */
  devueltoDelOrigen: Importe;
  /** Σ de los cobros de ese mismo origen. */
  cobradoDelOrigen: Importe;
}>;

export function efectoDelCobro(hechos: HechosDelCobro): EfectoDelCobro {
  if (hechos.anulado) return "SIN_EFECTO";
  if (hechos.devueltoDelOrigen.unidades <= 0n) return "VIGENTE";
  return hechos.devueltoDelOrigen.unidades >= hechos.cobradoDelOrigen.unidades
    ? "SIN_EFECTO"
    : "CON_DEVOLUCION";
}
