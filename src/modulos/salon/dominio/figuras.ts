import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { CasillaDeMesa } from "./celdas";
import { COLUMNAS_DEL_SALON, FILAS_DEL_SALON } from "./mesa";

/**
 * LAS FIGURAS DEL PLANO DEL SALÓN que no son mesas (etapa 2 del plano vivo; pedido del dueño del 11/12/2026): barra, pared, puerta, columna, cocina y zonas fuera del salón, cada una un rectángulo de casillas sobre la
 * misma cuadrícula de 14 × 9 que las mesas. Lista cerrada (denegar por defecto): lo que no figura se rechaza con un código estable. La base repite estos rangos en sus CHECK (`figura_*_ck`, 0171) y una prueba
 * compara las listas. Puro: sin reloj ni azar. Previene: una figura fuera de la cuadrícula, de un tipo que nadie declaró o una columna que ocupa más de una casilla.
 */
export const TIPOS_DE_FIGURA = [
  "BARRA",
  "PARED",
  "PUERTA",
  "COLUMNA",
  "COCINA",
  "FUERA_DEL_SALON",
] as const;
export type TipoDeFigura = (typeof TIPOS_DE_FIGURA)[number];

export type ErrorDeFigura =
  "TIPO_DE_FIGURA_INVALIDO" | "MEDIDAS_DE_FIGURA_INVALIDAS" | "FIGURA_FUERA_DEL_SALON";

/** Una figura como rectángulo: esquina superior izquierda (desde 1) y tamaño en casillas. */
export type RectanguloDeFigura = Readonly<{
  columna: number;
  fila: number;
  ancho: number;
  alto: number;
}>;

const esEntero = (n: unknown): n is number => Number.isSafeInteger(n);

export function tipoDeFigura(texto: string): Resultado<TipoDeFigura, "TIPO_DE_FIGURA_INVALIDO"> {
  const tipo = TIPOS_DE_FIGURA.find((t) => t === texto);
  return tipo === undefined ? err("TIPO_DE_FIGURA_INVALIDO") : ok(tipo);
}

/**
 * Valida el rectángulo de una figura: enteros, ancho 1 a 14, alto 1 a 9, la columna mide 1 × 1 y todo cae dentro de la cuadrícula. Devuelve el rectángulo tal cual.
 * `MEDIDAS_DE_FIGURA_INVALIDAS`: algo no es un entero o el tamaño está fuera de rango; `FIGURA_FUERA_DEL_SALON`: el tamaño es válido pero la figura se sale.
 */
export function rectanguloDeFigura(
  tipo: TipoDeFigura,
  r: RectanguloDeFigura,
): Resultado<RectanguloDeFigura, "MEDIDAS_DE_FIGURA_INVALIDAS" | "FIGURA_FUERA_DEL_SALON"> {
  if (![r.columna, r.fila, r.ancho, r.alto].every(esEntero))
    return err("MEDIDAS_DE_FIGURA_INVALIDAS");
  if (r.ancho < 1 || r.ancho > COLUMNAS_DEL_SALON || r.alto < 1 || r.alto > FILAS_DEL_SALON) {
    return err("MEDIDAS_DE_FIGURA_INVALIDAS");
  }
  if (tipo === "COLUMNA" && (r.ancho !== 1 || r.alto !== 1))
    return err("MEDIDAS_DE_FIGURA_INVALIDAS");
  if (
    r.columna < 1 ||
    r.fila < 1 ||
    r.columna + r.ancho - 1 > COLUMNAS_DEL_SALON ||
    r.fila + r.alto - 1 > FILAS_DEL_SALON
  ) {
    return err("FIGURA_FUERA_DEL_SALON");
  }
  return ok({ columna: r.columna, fila: r.fila, ancho: r.ancho, alto: r.alto });
}

/** Las casillas del rectángulo, por filas. Se asume un rectángulo ya validado. */
export function celdasDeFigura(r: RectanguloDeFigura): readonly CasillaDeMesa[] {
  const celdas: CasillaDeMesa[] = [];
  for (let fila = r.fila; fila < r.fila + r.alto; fila++) {
    for (let columna = r.columna; columna < r.columna + r.ancho; columna++) {
      celdas.push({ columna, fila });
    }
  }
  return celdas;
}

/** ¿Dos rectángulos comparten alguna casilla? */
export function seCruzan(a: RectanguloDeFigura, b: RectanguloDeFigura): boolean {
  return (
    a.columna < b.columna + b.ancho &&
    b.columna < a.columna + a.ancho &&
    a.fila < b.fila + b.alto &&
    b.fila < a.fila + a.alto
  );
}
