import type { Celda, HojaDePlanilla } from "../../primitivas/planilla/celda";
import type { EscritorDePlanilla } from "../../puertos/escritor-de-planilla";
import { FORMA_DE_UN_DECIMAL, textoInofensivo } from "../xlsx/celdas-de-xlsx";

/**
 * El escritor de planillas `.csv` (puerto `EscritorDePlanilla`, el mismo que el de `.xlsx`): escribe UNA hoja, la primera, como texto plano. UTF-8 con marca de orden (Excel la necesita para leer bien los acentos), coma como
 * separador, `\r\n` entre filas y comillas dobles solo donde hacen falta. Las tres reglas del archivo, las mismas que las del `.xlsx`:
 *  1. El dinero sale con el texto decimal EXACTO de la base (dos decimales, punto): nunca pasa por un número binario.
 *  2. Un texto que podría leerse como fórmula (`=`, `+`, `-`, `@`, tabulador, retorno de carro) lleva la comilla simple antepuesta (`textoInofensivo`, una sola regla); los números y las fechas no pasan por ella.
 *  3. Una fecha civil sale `aaaa-mm-dd`, sin hora ni zona. Una celda vacía queda vacía (nunca cero).
 * Un decimal que no tiene la forma de un decimal sale como texto inofensivo, nunca se descarta. Es puro: sin reloj, sin disco, sin red.
 * Previene: fórmulas inyectadas desde datos de clientes al abrir el archivo, e importes redondeados en silencio. Chequeo: `escritor-de-csv.test.ts`.
 */

const MARCA_DE_ORDEN = "﻿";
/** Lo que se PERMITE sin comillas: letras, dígitos, espacio y unos pocos signos. Todo lo demás (coma, comillas, saltos de línea…) va entre comillas, que siempre es CSV válido. */
const VA_SIN_COMILLAS = /^[\p{L}\p{N} ._:/()'-]*$/u;

const campo = (texto: string): string =>
  VA_SIN_COMILLAS.test(texto) ? texto : `"${texto.replaceAll('"', '""')}"`;

function textoDeLaCelda(celda: Celda): string {
  if (celda === null) return "";
  switch (celda.tipo) {
    case "texto":
      return textoInofensivo(celda.valor);
    case "entero":
      if (!Number.isSafeInteger(celda.valor)) throw new RangeError("celda: entero fuera de rango");
      return String(celda.valor);
    case "decimal":
      return FORMA_DE_UN_DECIMAL.test(celda.valor) ? celda.valor : textoInofensivo(celda.valor);
    case "fecha":
      return /^\d{4}-\d{2}-\d{2}$/.test(celda.valor) ? celda.valor : textoInofensivo(celda.valor);
  }
}

function armar(hojas: readonly HojaDePlanilla[]): Uint8Array {
  const hoja = hojas[0];
  if (hoja === undefined || hojas.length !== 1) {
    throw new RangeError("csv: se escribe exactamente una hoja");
  }
  const lineas = [
    hoja.encabezados.map((e) => campo(textoInofensivo(e))).join(","),
    ...hoja.filas.map((fila) => fila.map((c) => campo(textoDeLaCelda(c))).join(",")),
  ];
  return new TextEncoder().encode(`${MARCA_DE_ORDEN}${lineas.join("\r\n")}\r\n`);
}

export function crearEscritorDeCsv(): EscritorDePlanilla {
  return {
    escribir(hojas: readonly HojaDePlanilla[]): Promise<Uint8Array> {
      try {
        return Promise.resolve(armar(hojas));
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    },
  };
}
