import type { Resultado } from "../../../../primitivas/resultado/resultado";

/** Una tabla de celdas de texto, tal como la entrega cada lector (CSV o Excel): la celda vacía es `null`, nunca un número ni un tipo de dato de planilla. */
export type TablaDeCeldas = readonly (readonly (string | null)[])[];

/** Por qué un archivo se rechaza ENTERO (nada se importa). Códigos de máquina: el texto que ve la persona lo define la pantalla (CVC-7c). Ninguno lleva datos del archivo (ni CUIT ni nombres). */
export type ErrorDeArchivo =
  | Readonly<{
      codigo:
        | "ARCHIVO_VACIO"
        | "ARCHIVO_DEMASIADO_GRANDE"
        | "FORMATO_NO_RECONOCIDO"
        | "TEXTO_ILEGIBLE"
        | "CSV_MAL_FORMADO"
        | "FILAS_DE_MAS"
        | "COLUMNAS_DE_MAS"
        | "CELDA_DEMASIADO_LARGA"
        | "ARCHIVO_MALICIOSO"
        | "XLSX_NO_SOPORTADO"
        | "SIN_ENCABEZADO"
        | "TITULO_ILEGIBLE"
        | "ARCHIVO_DE_OTRO_CUIT";
    }>
  | Readonly<{
      codigo: "ENCABEZADO_NO_COINCIDE";
      /** Nombres de columna que el formato exige y no están. */
      faltan: readonly string[];
      /** Nombres de columna que el archivo trae y el formato no tiene (o que están repetidos). */
      sobran: readonly string[];
    }>;

export type ResultadoDeLectura = Resultado<TablaDeCeldas, ErrorDeArchivo>;
