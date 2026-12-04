import { SIN_SUCURSAL } from "./modelo-de-nuevo-gasto";

/**
 * El modelo de «Ajustar imputación» (Compras GS-3): el reparto nuevo que se escribe (un porcentaje por sucursal, o «sin sucursal») y el pedido que sale al servidor. Puro: sin React ni servidor. NO valida ninguna regla
 * (que los porcentajes sumen 100, que el motivo sea válido, que la sucursal sea de la empresa o esté dentro del alcance): lo decide el servidor, que devuelve el motivo si no. `sobreAjuste` es el número del ajuste cuya
 * imputación se vio al abrir la pantalla: si otra persona ajustó antes, el servidor lo rechaza y la pantalla recarga la vigente.
 */

export type ImputacionVigente = Readonly<{ sucursalId: string | null; porcentaje: string }>;

/** Lo que se escribe al abrir: el reparto vigente, un valor por sucursal (el id) o `SIN_SUCURSAL`. */
export function porcentajesIniciales(
  vigente: readonly ImputacionVigente[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(vigente.map((i) => [i.sucursalId ?? SIN_SUCURSAL, i.porcentaje]));
}

export type PedidoDeAjuste = Readonly<{
  comprobanteId: string;
  sobreAjuste: number;
  motivo: string;
  imputaciones: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
}>;

/** El pedido sin la clave (la agrega el envío por intento); `null` mientras falte el motivo o no haya ningún porcentaje escrito. Una fila en blanco no se manda. */
export function armarElPedidoDelAjuste(
  comprobanteId: string,
  sobreAjuste: number,
  porcentajes: Readonly<Record<string, string>>,
  motivo: string,
): PedidoDeAjuste | null {
  const imputaciones = Object.entries(porcentajes)
    .filter(([, porcentaje]) => porcentaje.trim() !== "")
    .map(([clave, porcentaje]) => ({
      sucursalId: clave === SIN_SUCURSAL ? null : clave,
      porcentaje: porcentaje.trim(),
    }));
  if (motivo.trim() === "" || imputaciones.length === 0) return null;
  return { comprobanteId, sobreAjuste, motivo, imputaciones };
}
