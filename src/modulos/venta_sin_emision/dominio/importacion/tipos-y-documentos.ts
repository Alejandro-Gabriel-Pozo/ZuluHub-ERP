import {
  FICHA_DE_TIPO_DE_VENTA_CARGADA,
  TIPOS_DE_VENTA_CARGADA,
  type TipoDeVentaCargada,
} from "../../../../primitivas/comprobante-fiscal/tipos-de-venta-cargada";
import type { FormatoDeArchivo } from "./valores-de-arca";

/**
 * Cómo se leen el TIPO de comprobante y el TIPO de documento del receptor de un reporte de ARCA. El tipo sale de la ficha de tipos de venta cargada (`tipos-de-venta-cargada.ts`: una sola fuente del código de ARCA):
 * 1, 3, 6, 7, 8 (y los demás de la lista de nueve) más 81, 83 y 195. Cualquier otro código (82, 196, 197, 201…) es «no soportado»: no se adivina ni se mapea por parecido. El Excel trae «6 - Factura B» y manda el
 * CÓDIGO (el texto que sigue es informativo); el CSV trae el código solo.
 * El documento: el CSV trae el código de ARCA y el Excel el texto («DNI»). La tabla es la de ARCA (CUIT 80, CUIL 86, CDI 87, DNI 96, pasaporte 94, sin identificar 99; las mismas de `CODIGO_DE_TIPO_DE_DOCUMENTO` de Fiscal,
 * que `tipos-y-documentos.test.ts` compara); un texto o código que no está acá no se adivina. SUPUESTO (NV, a confirmar con la muestra; DEC-CVC-041): los textos del Excel para pasaporte y sin identificar.
 */
const TIPO_POR_CODIGO: ReadonlyMap<number, TipoDeVentaCargada> = new Map(
  TIPOS_DE_VENTA_CARGADA.map((tipo) => [FICHA_DE_TIPO_DE_VENTA_CARGADA[tipo].codigo, tipo]),
);

/** El tipo del comprobante según la celda, o `null` si no se entiende o no está soportado. */
export function tipoDeArca(texto: string, formato: FormatoDeArchivo): TipoDeVentaCargada | null {
  const m = (formato === "CSV" ? /^(\d{1,3})$/ : /^(\d{1,3}) - (.+)$/).exec(texto);
  if (m === null || (formato === "EXCEL" && (m[2] ?? "").trim() === "")) return null;
  return TIPO_POR_CODIGO.get(Number(m[1])) ?? null;
}

export const CODIGO_DE_DOCUMENTO_SIN_IDENTIFICAR = 99;

const DOCUMENTO_POR_CODIGO: ReadonlyMap<number, string> = new Map([
  [80, "CUIT"],
  [86, "CUIL"],
  [87, "CDI"],
  [96, "DNI"],
  [94, "PASAPORTE"],
  [CODIGO_DE_DOCUMENTO_SIN_IDENTIFICAR, "SIN IDENTIFICAR"],
]);
const CODIGO_POR_TEXTO_DE_DOCUMENTO: ReadonlyMap<string, number> = new Map(
  [...DOCUMENTO_POR_CODIGO].map(([codigo, texto]) => [texto, codigo]),
);

/** El código de ARCA del tipo de documento según la celda, o `null` si no está en la tabla. */
export function codigoDeDocumentoDeArca(texto: string, formato: FormatoDeArchivo): number | null {
  if (formato === "CSV") {
    if (!/^\d{1,3}$/.test(texto)) return null;
    const codigo = Number(texto);
    return DOCUMENTO_POR_CODIGO.has(codigo) ? codigo : null;
  }
  const normalizado = texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
  return CODIGO_POR_TEXTO_DE_DOCUMENTO.get(normalizado) ?? null;
}
