import { FICHA_DE_TIPO_DE_COMPROBANTE_T } from "./tipos-de-factura-t";
import {
  FICHA_DE_TIPO_DE_COMPROBANTE,
  TIPOS_DE_COMPROBANTE_FISCAL,
  type TipoDeComprobanteFiscal,
} from "./tipos-de-comprobante";

/**
 * Los tipos de comprobante que puede tener un comprobante de VENTA CARGADO (CVC-0a; DEC-CVC-030): los nueve de siempre (`tipos-de-comprobante.ts`, los mismos que comparten Fiscal y Compras) más tres que solo
 * conoce quien carga o importa lo que se hizo afuera: el tique factura A (81), el tique (83) y la factura T (195), con los nombres oficiales de ARCA («TIQUE FACTURA A», «TIQUE», «FACTURA T»). Los 196 y 197 no entran.
 * Viven en una lista APARTE y no dentro de la de nueve a propósito: Fiscal (que emite) y Compras no los conocen, así que NO SE PUEDEN EMITIR por construcción (los `switch` y las tablas de Fiscal no los tienen),
 * y sumar un tipo nuevo acá no cambia el tipo de todo el sistema fiscal. Previene: que el facturador emita un tique o una T por el solo hecho de estar en la lista. Chequeo: `tipos-de-venta-cargada.test.ts`
 * (los nueve son el prefijo, cada código de ARCA, y que los tres no son tipos de Fiscal) y `test/arquitectura/compras-fuente-unica.test.ts` (los nueve siguen siendo los de Fiscal).
 *
 * SUPUESTOS (DEC-CVC-030; a confirmar con el contador, preguntas P5 y P1): el 83 no lleva letra (`letra: null`); la letra de la factura T es «T»; ninguno de los tres discrimina IVA y el importador toma sus importes TAL COMO VIENEN (no
 * pasan por `calcularDesglose`); la carga a mano de los dos tiques se rechaza (son de controlador fiscal); la factura T SÍ se carga a mano (DEC-CVC-060).
 */
export const TIPOS_ADICIONALES_DE_VENTA_CARGADA = [
  "TIQUE_FACTURA_A",
  "TIQUE",
  "FACTURA_T",
] as const;
export type TipoAdicionalDeVentaCargada = (typeof TIPOS_ADICIONALES_DE_VENTA_CARGADA)[number];

export const TIPOS_DE_VENTA_CARGADA = [
  ...TIPOS_DE_COMPROBANTE_FISCAL,
  ...TIPOS_ADICIONALES_DE_VENTA_CARGADA,
] as const;
export type TipoDeVentaCargada = (typeof TIPOS_DE_VENTA_CARGADA)[number];

export type LetraDeVentaCargada = "A" | "B" | "C" | "T";
export type ClaseDeVentaCargada = "FACTURA" | "NOTA_DE_DEBITO" | "NOTA_DE_CREDITO" | "TIQUE";

export type FichaDeVentaCargada = Readonly<{
  /** `null`: el tique (83) no lleva letra. */
  letra: LetraDeVentaCargada | null;
  clase: ClaseDeVentaCargada;
  /** El código de ARCA. */
  codigo: number;
  /** ¿Se puede cargar a mano? Los nueve de siempre y la factura T (DEC-CVC-060); los tiques entran solo por el importador. */
  cargaManual: boolean;
}>;

const DE_LOS_NUEVE = Object.fromEntries(
  TIPOS_DE_COMPROBANTE_FISCAL.map((tipo) => [
    tipo,
    { ...FICHA_DE_TIPO_DE_COMPROBANTE[tipo], cargaManual: true },
  ]),
) as Readonly<Record<TipoDeComprobanteFiscal, FichaDeVentaCargada>>;

export const FICHA_DE_TIPO_DE_VENTA_CARGADA: Readonly<
  Record<TipoDeVentaCargada, FichaDeVentaCargada>
> = {
  ...DE_LOS_NUEVE,
  TIQUE_FACTURA_A: { letra: "A", clase: "TIQUE", codigo: 81, cargaManual: false },
  TIQUE: { letra: null, clase: "TIQUE", codigo: 83, cargaManual: false },
  // La ficha de la T es UNA sola (`tipos-de-factura-t.ts`, DEC-FIS-036): el importador y `fiscal` leen de la misma.
  FACTURA_T: { ...FICHA_DE_TIPO_DE_COMPROBANTE_T.FACTURA_T, cargaManual: true },
};

export function esTipoDeVentaCargada(texto: string): texto is TipoDeVentaCargada {
  return (TIPOS_DE_VENTA_CARGADA as readonly string[]).includes(texto);
}

export type TipoDeCargaManual = TipoDeComprobanteFiscal | "FACTURA_T";

/** ¿Se puede cargar a mano? Falso para los tiques y para todo lo que no es un tipo conocido (cierra por defecto). */
export function esTipoDeCargaManual(texto: string): texto is TipoDeCargaManual {
  return esTipoDeVentaCargada(texto) && FICHA_DE_TIPO_DE_VENTA_CARGADA[texto].cargaManual;
}
