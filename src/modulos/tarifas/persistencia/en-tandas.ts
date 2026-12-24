/**
 * Cuántas filas lleva cada sentencia cuando se escriben muchas. Un `INSERT` admite 65.535 parámetros en total: con 11 a 14 columnas por fila, una sola sentencia falla pasadas unas 4.600 a
 * 6.000 filas (copiar una tarifa grande o quitar un concepto con muchos precios). Las tandas van en la transacción de quien llama: o entran todas o ninguna.
 */
export const FILAS_POR_TANDA = 1000;

/** Escribe `filas` de a tandas, en orden, y junta lo que devuelve cada una. Sin filas no corre ninguna sentencia. */
export async function enTandas<Fila, Hecho>(
  filas: readonly Fila[],
  escribir: (tanda: Fila[]) => Promise<readonly Hecho[]>,
): Promise<readonly Hecho[]> {
  const hechos: Hecho[] = [];
  for (let desde = 0; desde < filas.length; desde += FILAS_POR_TANDA) {
    hechos.push(...(await escribir(filas.slice(desde, desde + FILAS_POR_TANDA))));
  }
  return hechos;
}
