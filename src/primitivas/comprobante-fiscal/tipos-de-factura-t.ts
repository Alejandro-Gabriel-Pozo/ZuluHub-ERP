import type { ClaseDeComprobante } from "./tipos-de-comprobante";

/**
 * Los tres tipos de la FACTURA T de ARCA (alojamiento a turistas del exterior, servicio WSCT): la factura (195), la nota de débito (196) y la nota de crédito (197), todos con la letra «T». UNA sola ficha (DEC-FIS-036): quien carga una
 * T que se hizo afuera (el importador de ventas cargadas, que lee el 195 de acá) y el facturador (`fiscal`, que a futuro la emite) leen de la misma lista y del mismo código de ARCA, así no pueden divergir.
 *
 * NO se suman a los nueve de `tipos-de-comprobante.ts` a propósito: esos son los que comparte Compras (comprobantes de proveedor) y los que el facturador emite hoy por WSFE; la T va por otro servicio (WSCT) y Compras no la recibe.
 * Previene: que una compra acepte una T, o que `fiscal` emita una T por el solo hecho de estar en una lista compartida. Chequeo: `tipos-de-factura-t.test.ts` (la ficha, los códigos y que ninguno es de los nueve),
 * `test/arquitectura/compras-fuente-unica.test.ts` (Compras sigue con nueve y ninguno de estos) y `test/arquitectura/tipos-de-factura-t-aislados.test.ts` (Compras no importa este archivo).
 *
 * La clase se escribe como en `tipos-de-comprobante.ts` (`NOTA_DE_DEBITO`, `NOTA_DE_CREDITO`); la columna `clase` de `fiscal` usa su propia ortografía (`NOTA_DEBITO`) y la deriva del tipo. Pura: sin reloj, sin azar y sin importes.
 */
export const TIPOS_DE_COMPROBANTE_T = ["FACTURA_T", "NOTA_DEBITO_T", "NOTA_CREDITO_T"] as const;
export type TipoDeComprobanteT = (typeof TIPOS_DE_COMPROBANTE_T)[number];

export type FichaDeTipoT = Readonly<{
  letra: "T";
  clase: ClaseDeComprobante;
  /** El código de ARCA (WSCT): 195, 196 y 197. */
  codigo: number;
}>;

export const FICHA_DE_TIPO_DE_COMPROBANTE_T: Readonly<Record<TipoDeComprobanteT, FichaDeTipoT>> = {
  FACTURA_T: { letra: "T", clase: "FACTURA", codigo: 195 },
  NOTA_DEBITO_T: { letra: "T", clase: "NOTA_DE_DEBITO", codigo: 196 },
  NOTA_CREDITO_T: { letra: "T", clase: "NOTA_DE_CREDITO", codigo: 197 },
};

export function esTipoDeComprobanteT(texto: string): texto is TipoDeComprobanteT {
  return (TIPOS_DE_COMPROBANTE_T as readonly string[]).includes(texto);
}
