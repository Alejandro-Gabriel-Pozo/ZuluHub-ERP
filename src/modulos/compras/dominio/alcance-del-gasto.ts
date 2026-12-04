import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";

/**
 * El ALCANCE DE SUCURSALES de un gasto (Compras, tramo GS-3; diseño del 03/12/2026 §2.3, decisión del dueño del 04/12/2026): quien opera un gasto (verlo, pagarlo, anularlo, ajustar su imputación)
 * tiene que tener alcance sobre TODAS las sucursales con porcentaje mayor que cero de su imputación; «sin sucursal» (administración central) exige alcance «TODAS» y una lista vacía no alcanza a nada.
 * Es la regla del gasto y NO la de una factura de mercadería (que sigue por su recepción): una factura de la empresa sin recepción exige «TODAS» y eso no cambia. Puro y síncrono, sin base: el caso de uso lee
 * la imputación vigente bajo bloqueo y la pasa. Falla cerrado: una imputación sin ninguna fila con porcentaje (no debería existir: la base exige que sume 100,00) no se alcanza con una lista.
 *
 * SUPUESTO (DEC-COM-037, aceptado por el orquestador el 04/12/2026: «ver» con alcance sobre todas las sucursales del reparto): MIRAR un gasto usa esta misma regla (la conservadora); se afina si el dueño lo pide.
 */
/** Un porcentaje en cero (`"0"`, `"0.00"`): no cuenta para el alcance (la base y el dominio no lo admiten, pero la regla no depende de eso). */
const PORCENTAJE_EN_CERO = /^0+(?:\.0+)?$/;

export type FilaDeAlcanceDelGasto = Readonly<{
  /** `null` = «sin sucursal». */
  sucursalId: string | null;
  /** Texto decimal (`"60.00"`). */
  porcentaje: string;
}>;

export function alcanzaAlGasto(
  alcance: AlcanceDeSucursales,
  imputacion: readonly FilaDeAlcanceDelGasto[],
): boolean {
  if (alcance === "TODAS") return true;
  const conPorcentaje = imputacion.filter((fila) => !PORCENTAJE_EN_CERO.test(fila.porcentaje));
  if (conPorcentaje.length === 0) return false;
  return conPorcentaje.every(
    (fila) => fila.sucursalId !== null && alcance.some((id) => id === fila.sucursalId),
  );
}
