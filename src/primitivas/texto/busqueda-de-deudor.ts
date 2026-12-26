/**
 * Lo que se escribe para buscar a quién cobrarle («Cobrar deuda», DEC-CCL-035): hacen falta al menos tres letras o números. UNA regla para el servidor (que no busca con menos) y para la pantalla
 * (que apaga «Buscar» y dice por qué).
 */
const MINIMO_DE_LETRAS_O_NUMEROS = 3;

export const alcanzaParaBuscarDeudor = (texto: string): boolean =>
  (texto.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= MINIMO_DE_LETRAS_O_NUMEROS;

/** Los números de un documento tal como se escribe (con puntos, guiones o espacios), o `null` si lo escrito no es un documento. */
export function numerosDeUnDocumentoBuscado(texto: string): string | null {
  if (!/^[0-9 .-]+$/.test(texto)) return null;
  const numeros = texto.replace(/[^0-9]/g, "");
  return numeros.length >= MINIMO_DE_LETRAS_O_NUMEROS ? numeros : null;
}
