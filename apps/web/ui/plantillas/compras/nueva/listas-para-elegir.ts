/** Lo que ofrecen los buscadores de Compras, tal como lo entrega el servidor (se importa desde `modelo-de-nueva-compra`). */

/** Una presentación que se puede elegir, tal como la dijo el servidor (`productosParaComprar`): la cantidad es texto decimal en la unidad base. */
export type PresentacionParaElegir = Readonly<{
  id: string;
  nombre: string;
  cantidad: string;
  dePesoVariable: boolean;
}>;

/** Un producto que se puede comprar, tal como lo entrega `productosParaComprar` (la misma forma que `ProductosParaComprarEnLaPantalla`). */
type ProductoParaElegir = Readonly<{
  productoId: string;
  nombre: string;
  unidadBase: string;
  presentaciones?: readonly PresentacionParaElegir[];
  /** La alícuota de IVA de la ficha; `null` si no tiene. */
  alicuota?: string | null;
}>;
export type ProductosParaElegir = Readonly<{
  productos: readonly ProductoParaElegir[];
  /** Hay más que los que vinieron (el tope lo pone el servidor). */
  hayMas?: boolean;
}>;

/** Un proveedor de la lista de «Nueva compra»: el id, el nombre y si ya tiene su CUIT (sin él, la primera factura lo pide). */
export type ProveedorParaElegir = Readonly<{ id: string; nombre: string; tieneCuit: boolean }>;

/** Los proveedores de una búsqueda, y si quedaron más afuera (el tope lo pone el servidor). */
export type ProveedoresParaElegir = Readonly<{
  proveedores: readonly ProveedorParaElegir[];
  hayMas: boolean;
}>;
