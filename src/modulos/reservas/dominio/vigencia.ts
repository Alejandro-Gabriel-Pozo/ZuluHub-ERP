/** Una sola cuenta para el caso de uso y la lista: qué rige hoy y qué está programado (excepción con nombre en `consultas-sin-dominio`). */
/** Las vigencias de un tipo o de una capacidad: la que rige `hoy` (la última que empezó) y la próxima programada, si la hay. Las filas vienen en cualquier orden. */
export function vigenteYProxima<T extends Readonly<{ vigenteDesde: string }>>(
  filas: readonly T[],
  hoy: string,
): Readonly<{ vigente: T | null; proxima: T | null }> {
  let vigente: T | null = null;
  let proxima: T | null = null;
  for (const fila of filas) {
    if (fila.vigenteDesde <= hoy) {
      // Stryker disable EqualityOperator: equivalente en el desempate de las dos líneas que siguen (`>` y `<` contra `>=` y `<=`); la base no admite dos filas con la misma fecha (`capacidad_vigencia_uk` y `categoria_del_recurso_vigencia_uk`, 0168).
      if (vigente === null || fila.vigenteDesde > vigente.vigenteDesde) vigente = fila;
    } else if (proxima === null || fila.vigenteDesde < proxima.vigenteDesde) {
      proxima = fila;
    }
    // Stryker restore EqualityOperator
  }
  return { vigente, proxima };
}
