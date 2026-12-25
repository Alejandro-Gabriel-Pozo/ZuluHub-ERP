import type { Celda } from "../../../../../../src/primitivas/planilla/celda";
import { formatearImporte } from "../../../patrones/formato-fiscal";

/**
 * El modelo de vista del Libro IVA Compras (PR-LIVA-1): pasa la hoja que arma el servidor (`libro-iva-web.ts`, la MISMA que baja el Excel) a texto de pantalla. Puro: sin React ni servidor. No calcula ningún importe
 * (muestra lo que devuelve el servidor, con el formato de pesos de todas las pantallas) y un dato ausente es una celda vacía, nunca un cero. El importe negativo de una nota de crédito o de una anulación sale con su signo.
 */

export type LibroIvaParaLaPantalla = Readonly<{
  nombre: string;
  encabezados: readonly string[];
  filas: readonly (readonly Celda[])[];
  /** Fechas civiles `AAAA-MM-DD` del período que se aplicó. */
  desde: string;
  hasta: string;
  /** El aviso de lo cargado en «Otro tributo», ya resuelto por el servidor; `null` sin nada que avisar. */
  aviso: string | null;
}>;

/** Una fecha civil `AAAA-MM-DD` como «DD/MM/AAAA». */
const fechaParaMostrar = (valor: string): string => {
  const [anio, mes, dia] = valor.split("-");
  return `${dia}/${mes}/${anio}`;
};

export function celdaParaMostrar(celda: Celda): string {
  if (celda === null) return "";
  switch (celda.tipo) {
    case "texto":
      return celda.valor;
    case "decimal":
      return formatearImporte(celda.valor);
    case "fecha":
      return fechaParaMostrar(celda.valor);
    case "entero":
      return String(celda.valor);
  }
}

/** ¿La columna lleva importes? Se alinea a la derecha. Todas las celdas con valor de la columna son decimales. */
export function columnasNumericas(
  filas: readonly (readonly Celda[])[],
  columnas: number,
): boolean[] {
  return Array.from({ length: columnas }, (_, i) => {
    const valores = filas.map((f) => f[i] ?? null).filter((c) => c !== null);
    return valores.length > 0 && valores.every((c) => c.tipo === "decimal");
  });
}

export type LibroArmado = Readonly<{
  encabezados: readonly string[];
  numericas: readonly boolean[];
  filas: readonly (readonly string[])[];
  /** La última fila de la hoja son los totales por columna. */
  totales: readonly string[];
}>;

export function armarElLibroParaMostrar(libro: LibroIvaParaLaPantalla): LibroArmado {
  const cuerpo = libro.filas.slice(0, -1);
  const ultima = libro.filas.at(-1) ?? [];
  return {
    encabezados: libro.encabezados,
    numericas: columnasNumericas(libro.filas, libro.encabezados.length),
    filas: cuerpo.map((f) => f.map(celdaParaMostrar)),
    totales: ultima.map(celdaParaMostrar),
  };
}
