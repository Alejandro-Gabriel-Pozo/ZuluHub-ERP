import { crearEscritorDeCsv } from "../adaptadores/csv/escritor-de-csv";
import { crearEscritorDeXlsx } from "../adaptadores/xlsx/escritor-de-xlsx";
import type { EscritorDePlanilla } from "../puertos/escritor-de-planilla";

/** El escritor de planillas de la aplicación: el adaptador `.xlsx`. Es la única puerta de la web al escritor (las rutas no importan adaptadores). */
export const crearEscritorDePlanilla = (): EscritorDePlanilla => crearEscritorDeXlsx();

/** El escritor del `.csv` de una sola hoja (mismo puerto): para quien ofrece también el archivo como texto plano. */
export const crearEscritorDeCsvDePlanilla = (): EscritorDePlanilla => crearEscritorDeCsv();
