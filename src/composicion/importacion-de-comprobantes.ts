import { leerXlsx } from "../adaptadores/xlsx/lector-de-xlsx";
import {
  BYTES_MAXIMOS_DEL_ARCHIVO,
  COLUMNAS_MAXIMAS,
  FILAS_MAXIMAS_DE_DATOS,
  CARACTERES_MAXIMOS_POR_CELDA,
  formatoPorContenido,
  interpretarTabla,
  leerCsv,
  type ErrorDeArchivo,
  type ResultadoDeLaInterpretacion,
} from "../modulos/venta_sin_emision/publico";
import { err, type Resultado } from "../primitivas/resultado/resultado";

/**
 * Lee un archivo de «Mis Comprobantes Emitidos» de ARCA (Excel o CSV) y lo deja en filas del modelo interno (CVC-7a; brief PR-CVC-7). El formato se decide por el CONTENIDO del archivo (firma ZIP o no), no por su nombre ni por el tipo que declara
 * quien lo sube; el lector del .xlsx (adaptador) y el del CSV (módulo) entregan la MISMA tabla de celdas y la interpretación estricta es una sola. Lectura pura: no escribe nada, no guarda el archivo, no toca la base. La vista previa y la
 * confirmación por lote son CVC-7b. El CUIT que se compara con el del título del Excel sale de la EMPRESA ACTIVA que valida el servidor, nunca de lo que mande el navegador. Previene: que cada formato se lea por su cuenta con reglas distintas.
 * Chequeo: `importacion-de-comprobantes.test.ts` (los dos formatos llegan a las mismas filas, el archivo de otra empresa se rechaza y los ataques al ZIP también).
 */
export function leerArchivoDeComprobantes(
  bytes: Uint8Array,
  cuitDeLaEmpresaActiva: string,
): Resultado<ResultadoDeLaInterpretacion, ErrorDeArchivo> {
  const formato = formatoPorContenido(bytes);
  if (formato === "CSV") {
    const tabla = leerCsv(bytes);
    return tabla.ok ? interpretarTabla(tabla.valor, "CSV", cuitDeLaEmpresaActiva) : tabla;
  }
  const tabla = leerXlsx(bytes, {
    bytesMaximos: BYTES_MAXIMOS_DEL_ARCHIVO,
    // La hoja trae además la fila del título y la del encabezado.
    filasMaximas: FILAS_MAXIMAS_DE_DATOS + 2,
    columnasMaximas: COLUMNAS_MAXIMAS,
    largoMaximoDeCelda: CARACTERES_MAXIMOS_POR_CELDA,
  });
  if (!tabla.ok) return err({ codigo: tabla.error });
  return interpretarTabla(tabla.valor, "EXCEL", cuitDeLaEmpresaActiva);
}
