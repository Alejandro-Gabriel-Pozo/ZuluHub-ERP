/**
 * El modelo de «Nueva orden» (N4; maqueta `orden.html`): lo que se escribe y el pedido que sale. Puro: sin React ni servidor. NO calcula nada (ni cantidades ni importes): arma el pedido con lo escrito y el
 * servidor valida todo (que el proveedor, la sucursal y los productos sirvan, que la cantidad sea mayor que cero, que el precio sea válido). La cantidad va en la unidad base del producto (sin presentaciones, sin
 * otra unidad); el precio, por unidad base y opcional: en blanco es «Sin precio», nunca cero.
 */

/** Una línea tal como se escribe: todo texto, el producto con su unidad base (la que dijo el servidor). */
export type LineaEscrita = Readonly<{
  /** Identifica la línea en la pantalla (no viaja). */
  id: number;
  productoId: string;
  nombre: string;
  /** El código de la unidad base del producto, tal como lo dijo el servidor. */
  unidadBase: string;
  /** Texto decimal canónico o `""`. */
  cantidad: string;
  /** Texto decimal canónico o `""` (sin precio). */
  precio: string;
}>;

export const lineaNueva = (
  id: number,
  producto: Readonly<{ productoId: string; nombre: string; unidadBase: string }>,
): LineaEscrita => ({
  id,
  productoId: producto.productoId,
  nombre: producto.nombre,
  unidadBase: producto.unidadBase,
  cantidad: "",
  precio: "",
});

export const idSiguienteDeLinea = (lineas: readonly LineaEscrita[]): number =>
  lineas.reduce((mayor, l) => Math.max(mayor, l.id), 0) + 1;

export const conLinea = (
  lineas: readonly LineaEscrita[],
  id: number,
  cambios: Partial<Pick<LineaEscrita, "cantidad" | "precio">>,
): readonly LineaEscrita[] => lineas.map((l) => (l.id === id ? { ...l, ...cambios } : l));

/** Los productos que quedan para elegir: los que ya están en la orden no se ofrecen otra vez (una línea por producto). */
export const sinLosYaPedidos = <T extends Readonly<{ productoId: string }>>(
  productos: readonly T[],
  lineas: readonly LineaEscrita[],
): readonly T[] => productos.filter((p) => !lineas.some((l) => l.productoId === p.productoId));

export type PedidoDeLaOrden = Readonly<{
  proveedorId: string;
  sucursalId: string | null;
  entrega: string | null;
  lineas: readonly Readonly<{ productoId: string; cantidad: string; precio: string | null }>[];
}>;

/**
 * El pedido que sale al guardar el borrador. Sin sucursal elegida, sin destino (nunca «todas»); sin fecha, sin entrega; sin precio, «Sin precio». Una línea sin cantidad NO se descarta en silencio: sale igual y
 * el servidor la rechaza (nunca se guarda una orden distinta de la que se ve).
 */
export function armarElPedidoDeLaOrden(
  proveedorId: string,
  sucursalId: string,
  entrega: string,
  lineas: readonly LineaEscrita[],
): PedidoDeLaOrden {
  return {
    proveedorId,
    sucursalId: sucursalId === "" ? null : sucursalId,
    entrega: entrega === "" ? null : entrega,
    lineas: lineas.map((l) => ({
      productoId: l.productoId,
      cantidad: l.cantidad,
      precio: l.precio === "" ? null : l.precio,
    })),
  };
}

/** ¿Se puede guardar? Hay proveedor, al menos una línea y todas con cantidad. Es solo ayuda para apagar el botón: el servidor valida. */
export const ordenCompleta = (
  proveedorId: string | null,
  lineas: readonly LineaEscrita[],
): boolean => proveedorId !== null && lineas.length > 0 && lineas.every((l) => l.cantidad !== "");
