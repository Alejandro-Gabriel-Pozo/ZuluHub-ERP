/**
 * El período máximo de un archivo exportado (Excel): 12 meses (dueño, 25/11/2026). Una sola definición: la exportación de compras y la de movimientos de stock la importan.
 */
export const MESES_MAXIMOS_DE_LA_EXPORTACION = 12;

const FORMA = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * ¿`hasta` cae antes del mismo día un año después de `desde`? Con `desde` = 01/07/2026 el último `hasta` válido es el 30/06/2027 (12 meses justos). Compara textos
 * `AAAA-MM-DD` ya validados como fechas civiles por quien llama (la comparación de texto ordena igual que el calendario); sin reloj.
 */
export function periodoDeLaExportacionValido(desde: string, hasta: string): boolean {
  const d = FORMA.exec(desde);
  if (d === null || FORMA.exec(hasta) === null || desde > hasta) return false;
  const limite = `${Number(d[1]) + MESES_MAXIMOS_DE_LA_EXPORTACION / 12}-${d[2]}-${d[3]}`;
  return hasta < limite;
}
