import { err, ok } from "../../../../primitivas/resultado/resultado";
import {
  BYTES_MAXIMOS_DEL_ARCHIVO,
  COLUMNAS_MAXIMAS,
  FILAS_MAXIMAS_DE_DATOS,
  CARACTERES_MAXIMOS_POR_CELDA,
} from "./limites";
import type { ResultadoDeLectura } from "./tabla";

/**
 * El lector del CSV de ARCA («Mis Comprobantes Emitidos» exportado): UTF-8 (con o sin BOM: el decodificador lo descarta), separador «;», comillas dobles (`""` es una comilla), fin de línea CRLF o LF. Entrega una tabla de texto y NADA más: qué columna es qué, los
 * importes y las fechas los decide `interpretar-tabla.ts`. Todo nace cerrado: bytes que no son UTF-8, una comilla sin cerrar, un `"` en medio de una celda sin comillas, o un límite pasado rechazan el archivo ENTERO (no se repara ni se trunca).
 * Las líneas en blanco del final se ignoran; una en el medio es una fila vacía y se conserva (la cuenta de filas del archivo no se corre). Una celda que empieza con `=`, `+`, `-` o `@` no se ejecuta nunca: acá es solo texto.
 * Previene: un CSV mal formado que se lee «a medias» y mezcla columnas. Chequeo: `lector-de-csv.test.ts`.
 */
const SEPARADOR = ";";

export function leerCsv(bytes: Uint8Array): ResultadoDeLectura {
  if (bytes.byteLength === 0) return err({ codigo: "ARCHIVO_VACIO" });
  if (bytes.byteLength > BYTES_MAXIMOS_DEL_ARCHIVO)
    return err({ codigo: "ARCHIVO_DEMASIADO_GRANDE" });
  let texto: string; // `TextDecoder` ya descarta el BOM inicial (`ignoreBOM: false`)
  try {
    texto = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return err({ codigo: "TEXTO_ILEGIBLE" });
  }

  const filas: (string | null)[][] = [];
  let fila: (string | null)[] = [];
  let celda = "";
  let entreComillas = false;
  let comillasUsadas = false;
  let hayAlgoEnLaFila = false;

  const cerrarCelda = (): boolean => {
    if (celda.length > CARACTERES_MAXIMOS_POR_CELDA) return false;
    fila.push(celda === "" && !comillasUsadas ? null : celda);
    celda = "";
    comillasUsadas = false;
    return true;
  };

  for (let i = 0; i < texto.length; i += 1) {
    const c = texto.charAt(i);
    if (entreComillas) {
      if (c === '"') {
        if (texto.charAt(i + 1) === '"') {
          celda += '"';
          i += 1;
        } else {
          entreComillas = false;
        }
      } else {
        celda += c;
        if (celda.length > CARACTERES_MAXIMOS_POR_CELDA)
          return err({ codigo: "CELDA_DEMASIADO_LARGA" });
      }
      continue;
    }
    if (c === '"') {
      if (celda !== "" || comillasUsadas) return err({ codigo: "CSV_MAL_FORMADO" });
      entreComillas = true;
      comillasUsadas = true;
      hayAlgoEnLaFila = true;
    } else if (c === SEPARADOR) {
      hayAlgoEnLaFila = true;
      if (!cerrarCelda()) return err({ codigo: "CELDA_DEMASIADO_LARGA" });
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto.charAt(i + 1) === "\n") i += 1;
      if (!cerrarCelda()) return err({ codigo: "CELDA_DEMASIADO_LARGA" });
      filas.push(fila);
      fila = [];
      hayAlgoEnLaFila = false;
      if (filas.length > FILAS_MAXIMAS_DE_DATOS + 1) return err({ codigo: "FILAS_DE_MAS" });
    } else {
      if (comillasUsadas) return err({ codigo: "CSV_MAL_FORMADO" });
      celda += c;
      hayAlgoEnLaFila = true;
      if (celda.length > CARACTERES_MAXIMOS_POR_CELDA)
        return err({ codigo: "CELDA_DEMASIADO_LARGA" });
    }
    if (fila.length > COLUMNAS_MAXIMAS) return err({ codigo: "COLUMNAS_DE_MAS" });
  }
  if (entreComillas) return err({ codigo: "CSV_MAL_FORMADO" });
  if (hayAlgoEnLaFila || celda !== "" || fila.length > 0) {
    if (!cerrarCelda()) return err({ codigo: "CELDA_DEMASIADO_LARGA" });
    filas.push(fila);
  }
  while (filas.length > 0 && (filas[filas.length - 1] ?? []).every((c) => c === null)) filas.pop();
  if (filas.length === 0) return err({ codigo: "ARCHIVO_VACIO" });
  if (filas.length > FILAS_MAXIMAS_DE_DATOS + 1) return err({ codigo: "FILAS_DE_MAS" });
  if (filas.some((f) => f.length > COLUMNAS_MAXIMAS)) return err({ codigo: "COLUMNAS_DE_MAS" });
  return ok(filas);
}
