/**
 * Lo más largo que puede ser un nombre de host (RFC 1035: 253 caracteres sin el punto final). Una sola fuente: el dominio de marcas, el
 * ingreso de la landing y el host de la autenticación la importan; la base lo copia en `dominio.host` (`host_valido`).
 * Previene: dos topes de host que se desfasan y aceptan en una puerta lo que la otra rechaza. Chequeo: `test/arquitectura/fuente-unica.test.ts`.
 */
export const LARGO_MAXIMO_DEL_HOST = 253;
