/**
 * Los parámetros públicos que son una POSICIÓN (un entero chico, desde 1): el lugar de una promoción y el plato dentro de su lugar. Lista cerrada de nombres y una sola forma permitida: de 1 a 3
 * dígitos, sin ceros a la izquierda, sin signo, sin decimales ni espacios. NO pasan por el parser de importes (un entero disfrazado de dinero sería una trampa) ni aceptan texto libre.
 * Previene: que una posición viaje con forma de importe o que se cuele un texto en un marcador. Chequeo: `parametros-enteros.test.ts` (acepta 1 a 999 y rechaza lo demás, con una violación inyectada por forma)
 * y `respuesta.test.ts` (un código con posiciones sin válidas cierra con el genérico).
 */
export const PARAMETROS_QUE_SON_POSICION: readonly string[] = ["lugar", "plato"];

const FORMA_DE_POSICION = /^[1-9][0-9]{0,2}$/;

export function esPosicionPublica(valor: unknown): valor is string {
  return typeof valor === "string" && FORMA_DE_POSICION.test(valor);
}
