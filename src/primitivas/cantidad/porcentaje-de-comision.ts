/** Lo más largo que se escribe: «100,00». */
export const MAXIMO_DE_CARACTERES_DEL_PORCENTAJE = 6;

const PERMITIDO = /^(?<entero>100(?=(\.0{1,2})?$)|\d{1,2})(\.(?<decimales>\d{1,2}))?$/;

/**
 * FICHA DEL DATO: PORCENTAJE DE COMISIÓN de una agencia: de 0 a 100 con hasta dos decimales (0510 lo repite). Devuelve la forma guardada (`10.50`) o `null` si no es eso.
 * Previene: un porcentaje negativo, mayor que 100 o con más decimales que los guardados.
 */
export function porcentajeDeComisionDesdeTexto(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const grupos = PERMITIDO.exec(texto)?.groups;
  if (grupos === undefined) return null;
  return `${BigInt(grupos["entero"] ?? "0").toString()}.${(grupos["decimales"] ?? "").padEnd(2, "0")}`;
}
