import {
  FICHA_DE_TIPO_DE_VENTA_CARGADA,
  TIPOS_ADICIONALES_DE_VENTA_CARGADA,
  esTipoDeVentaCargada,
} from "./tipos-de-venta-cargada";

/**
 * Cómo se lee un comprobante cargado (CVC-3b-1): lo puro de las consultas de la lista y del detalle, sin base ni reloj.
 *  - El importe de una NOTA DE CRÉDITO se muestra con signo menos (se guarda positivo): `importeConSigno`. El texto es decimal exacto (`numeric(18,2)`), nunca un `number`.
 *  - Los tres tipos que solo conoce el importador (tique factura A, tique y factura T) NO tienen tratamiento de libro IVA definido (preguntas P1 y P5 al contador): de ellos se muestra SOLO el total, aunque el comprobante guardado traiga neto, IVA o líneas (`tratamientoDelTipo`).
 * Un tipo que no está en la lista de tipos de venta cargada no tiene tratamiento (`null`): quien lee FALLA CERRADO, no inventa uno.
 * Previene: mostrar un IVA que nadie definió para un tique o una factura T, y mostrar una nota de crédito como si sumara. Chequeo: `presentacion-de-venta-cargada.test.ts`.
 */

export type TratamientoDelTipo = "CON_DESGLOSE" | "SOLO_TOTAL";

export function tratamientoDelTipo(tipo: string): TratamientoDelTipo | null {
  if (!esTipoDeVentaCargada(tipo)) return null;
  return (TIPOS_ADICIONALES_DE_VENTA_CARGADA as readonly string[]).includes(tipo)
    ? "SOLO_TOTAL"
    : "CON_DESGLOSE";
}

/** La letra del tipo (`null` para el tique, que no lleva) o `undefined` si el tipo no existe. */
export function letraDelTipo(tipo: string): string | null | undefined {
  return esTipoDeVentaCargada(tipo) ? FICHA_DE_TIPO_DE_VENTA_CARGADA[tipo].letra : undefined;
}

const ES_DECIMAL = /^\d+(\.\d+)?$/;
const ES_CERO = /^0+(\.0+)?$/;

/** El importe como se muestra: una nota de crédito lleva el signo menos (salvo el cero); el resto, tal cual. Un texto que no es un decimal exacto se rechaza (`null`). */
export function importeConSigno(clase: string, total: string): string | null {
  if (!ES_DECIMAL.test(total)) return null;
  return clase === "NOTA_DE_CREDITO" && !ES_CERO.test(total) ? `-${total}` : total;
}
