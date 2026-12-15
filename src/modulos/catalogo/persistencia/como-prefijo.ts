import { sql, type RawBuilder } from "kysely";

/**
 * Lo que se busca con `LIKE 'texto%'` (por prefijo): escapa `%`, `_` y `\` del texto, que es del usuario, y agrega el `%` final. Se usa con `escape '\\'`.
 * Vive acá, una sola vez, y el stock la importa por `publico.ts`: antes estaba escrita en los dos módulos. Previene: que un `%` o un `_` escrito en el buscador
 * ensanche la búsqueda en un módulo y no en el otro. Chequeo: `como-prefijo.test.ts`.
 */
export const comoPrefijo = (texto: string): string => `${texto.replace(/[\\%_]/g, "\\$&")}%`;

/** Vocales con tilde que la búsqueda por texto trata como su letra sin tilde (la `ñ` NO: es otra letra). `nombre_clave` es NFC en minúsculas, no sin tildes. */
const CON_TILDE = "áéíóúü";
const SIN_TILDE = "aeiouu";

/** Minúsculas y sin tildes de vocal, igual que lo hace `translate(nombre_clave, CON_TILDE, SIN_TILDE)` de la consulta. */
export const sinTildesParaBuscar = (texto: string): string =>
  [...texto.normalize("NFC").toLowerCase()]
    .map((c) => {
      const i = CON_TILDE.indexOf(c);
      return i < 0 ? c : (SIN_TILDE[i] ?? c);
    })
    .join("");

/** Lo que se busca con `LIKE '%texto%'` (en cualquier parte del nombre): escapa `%`, `_` y `\` y rodea con `%`. Se usa con `escape '\\'`. */
export const comoContiene = (texto: string): string =>
  `%${sinTildesParaBuscar(texto).replace(/[\\%_]/g, "\\$&")}%`;

/** La condición «el nombre contiene el texto» (sin mayúsculas ni tildes de vocal) sobre una columna `nombre_clave`. Una sola regla para la lista de productos y los insumos. */
export const nombreContiene = (columna: string, texto: string): RawBuilder<boolean> =>
  sql<boolean>`translate(${sql.ref(columna)}, ${CON_TILDE}, ${SIN_TILDE}) like ${comoContiene(texto)} escape '\\'`;
