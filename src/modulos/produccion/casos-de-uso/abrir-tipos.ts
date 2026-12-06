/** Lo que entra y sale de abrir una orden de producción (aparte para que `abrir-orden.ts` y `abrir-sin-mover.ts` no se importen entre sí). */

export type EntradaDeAbrirOrden = Readonly<{
  /** Lo manda la pantalla (UUID): es la idempotencia del alta. */
  id: string;
  productoId: string;
  /** Texto decimal exacto, mayor que cero, en `unidadId`. */
  cantidad: string;
  unidadId: string;
  depositoId: string;
  depositoDestinoId: string;
  /** `["stock.existencia_negativa"]` si la persona aceptó producir con faltante (nivel `AVISAR`: «Producir igual»). */
  confirmaciones?: readonly string[] | undefined;
  /** El vencimiento del lote de la tanda (`AAAA-MM-DD`); lo exige un artículo con control `LOTE_Y_VENCIMIENTO` (DEC-PRO-107: la tanda entra al abrir). */
  vence?: string | null | undefined;
}>;

export type EsperadoDeOrden = Readonly<{
  articuloId: string;
  productoId: string;
  /** Texto decimal exacto, en la unidad de stock del insumo. */
  cantidad: string;
  unidadId: string;
}>;

export type FaltanteDeOrden = Readonly<{
  productoId: string;
  /** Lo que hay en el depósito de origen (puede ser negativo). */
  existencia: string;
  /** Lo que necesita la orden. */
  necesario: string;
  unidadId: string;
}>;

export type SalidaDeAbrirOrden = Readonly<{
  ordenId: string;
  numero: number;
  esperados: readonly EsperadoDeOrden[];
  faltantes: readonly FaltanteDeOrden[];
  yaExistia: boolean;
  /** `true`: la tanda ya entró al stock (los ingredientes se descontaron y el producto se dio de alta) y la orden está CERRADA; `false`: una orden abierta de antes, sin movimientos. */
  entroAlStock: boolean;
}>;
