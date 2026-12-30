/**
 * Los límites de la exportación de compras a Excel (dueño, 25/11/2026; una regla, un lugar): hasta 20.000 filas de detalle o 12 meses por pedido, lo que ocurra
 * primero. Por encima NO se corta en silencio ni se arma a medias: se rechaza el pedido entero. Previene: una petición web que arma un archivo sin tope (memoria y
 * tiempo de la función) y un archivo parcial que parece completo. Chequeo: `exportacion-limites.test.ts`.
 */
export { FILAS_MAXIMAS_DE_LA_EXPORTACION } from "../../../../primitivas/planilla/filas-maximas";
export {
  MESES_MAXIMOS_DE_LA_EXPORTACION,
  periodoDeLaExportacionValido,
} from "../../../../primitivas/planilla/periodo-de-exportacion";
/** Cuántas compras se leen por vuelta dentro de la misma transacción (las consultas por lote no crecen con el período). */
export const TAMANO_DE_TANDA_DE_LA_EXPORTACION = 500;
