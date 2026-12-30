import type { DetalleDeComprobante } from "../modulos/fiscal/publico";

/** Lo acreditado de un comprobante tal como sale a la pantalla. Vive aparte para que `facturacion-web.ts` no pase el tope de líneas. */
export type LoAcreditado = Pick<
  DetalleDeComprobante,
  "acreditado" | "faltaAcreditar" | "enTramiteQueCubre" | "acreditacion"
>;

export const conAcreditacion = (c: DetalleDeComprobante): LoAcreditado => ({
  acreditado: c.acreditado,
  ...(c.faltaAcreditar === undefined ? {} : { faltaAcreditar: c.faltaAcreditar }),
  ...(c.enTramiteQueCubre === undefined ? {} : { enTramiteQueCubre: c.enTramiteQueCubre }),
  acreditacion: c.acreditacion,
});
