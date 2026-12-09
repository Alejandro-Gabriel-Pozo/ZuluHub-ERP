/**
 * Los límites de un archivo de importación de ARCA (CVC-7a; plan aprobado por Padre el 09/12/2026, SUPUESTO reversible: una constante cada uno; DEC-CVC-040). Un archivo que se pasa se RECHAZA entero con un error claro:
 * nunca se trunca en silencio. Con la muestra real (≈ 7.400 filas solo de tiques) sobra. Previene: un archivo gigante (o armado para serlo) que agote la memoria del servidor. Chequeo: `lector-de-csv.test.ts`
 * y `interpretar-tabla.test.ts` (cada límite, justo en el borde y uno más). Los topes propios del ZIP (entradas, tamaño descomprimido) viven en el adaptador que lo abre: `src/adaptadores/xlsx/lector-de-xlsx.ts`.
 */
export const BYTES_MAXIMOS_DEL_ARCHIVO = 10 * 1024 * 1024;
export const FILAS_MAXIMAS_DE_DATOS = 50_000;
export const COLUMNAS_MAXIMAS = 40;
export const CARACTERES_MAXIMOS_POR_CELDA = 200;
