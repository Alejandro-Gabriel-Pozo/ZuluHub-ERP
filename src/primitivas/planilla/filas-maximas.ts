/**
 * Tope de filas de UNA exportación a planilla (compras, cuenta corriente, comprobantes de venta sin emisión): por encima NO se corta en silencio ni se arma
 * a medias, se rechaza el pedido entero. Una sola fuente: cada módulo la importa de acá. Previene: una petición web que arma un archivo sin tope (memoria y
 * tiempo de la función), un archivo parcial que parece completo y tres topes que se desfasan entre exportaciones. Chequeo: `test/arquitectura/fuente-unica.test.ts`.
 */
export const FILAS_MAXIMAS_DE_LA_EXPORTACION = 20_000;
