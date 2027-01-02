/**
 * Una elección de la hoja de venta: una por cada `(posición, unidad)` del combo. En un lugar fijo no se manda producto. La medida se manda solo si el plato
 * ofrece varias (0189).
 */
export type EleccionDeLineaDeConjunto = Readonly<{
  posicion: number;
  unidad: number;
  productoId?: string | undefined;
  varianteOpcionId?: string | undefined;
  opcionIds: readonly string[];
}>;

/**
 * Una promoción en la venta del mostrador (E8-T10, PR-E2a): una línea más del pedido, junto a los productos sueltos. Se vende de a UNO (cantidad 1: dos promociones son dos líneas, cada una con su
 * `lineaId`), con las elecciones de quien vende por cada lugar; el precio sale del catálogo (`cotizarConjunto`), nunca del pedido. Este archivo es de quien arma la entrada y de quien la cotiza o la
 * escribe, para que `vender-y-cobrar`, `vender-a-cuenta` y `cotizar-venta-rapida` no se importen entre sí.
 */
export type PromocionDeLaVenta = Readonly<{
  productoId: string;
  elecciones: readonly EleccionDeLineaDeConjunto[];
}>;

export type LineaDePromocion = Readonly<{
  /** Lo manda la pantalla (idempotencia de la línea). */
  lineaId: string;
  promocion: PromocionDeLaVenta;
}>;

/** Cuántas promociones entran en una venta del mostrador: cada una cotiza y sella una unidad por lugar dentro de la misma transacción. */
export const MAXIMO_DE_PROMOCIONES_POR_VENTA = 20;

export const esLineaDePromocion = <L extends object>(
  linea: L,
): linea is Extract<L, { promocion: PromocionDeLaVenta }> => "promocion" in linea;

/** ¿Esta línea del pedido pide un importe distinto del de catálogo? */
export const cambiaElImporte = (linea: object): boolean =>
  "importeCambiado" in linea && linea.importeCambiado !== undefined;

/** Las elecciones con la forma que pide el catálogo (`cotizarConjunto`): lo que no se manda es `null`. */
export const eleccionesParaElCatalogo = (elecciones: readonly EleccionDeLineaDeConjunto[]) =>
  elecciones.map((e) => ({
    posicion: e.posicion,
    unidad: e.unidad,
    productoId: e.productoId ?? null,
    varianteOpcionId: e.varianteOpcionId ?? null,
    opcionIds: e.opcionIds,
  }));
