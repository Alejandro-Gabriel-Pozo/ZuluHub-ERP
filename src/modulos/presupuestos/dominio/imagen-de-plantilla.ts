import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * La imagen de la firma de la plantilla. El tipo sale de los BYTES (la firma del formato), nunca del nombre ni de lo que declare el navegador. Solo PNG y JPG, que son los que el PDF
 * sabe dibujar. El tope lo repite la base (0223). Puro.
 */
export const TOPE_DE_BYTES_DE_LA_FIRMA = 307_200;

export type TipoDeImagen = "image/png" | "image/jpeg";

const FIRMAS: readonly (readonly [TipoDeImagen, readonly number[]])[] = [
  ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ["image/jpeg", [0xff, 0xd8, 0xff]],
];

export function tipoDeImagenDe(bytes: Uint8Array): Resultado<TipoDeImagen, "IMAGEN_INVALIDA"> {
  if (bytes.length > TOPE_DE_BYTES_DE_LA_FIRMA) return err("IMAGEN_INVALIDA");
  const tipo = tipoPorSusBytes(bytes);
  return tipo === null ? err("IMAGEN_INVALIDA") : ok(tipo);
}

/** PNG o JPG según el comienzo de los bytes; `null` si no es ninguno (vacío o más corto que la firma del formato tampoco). */
export function tipoPorSusBytes(bytes: Uint8Array): TipoDeImagen | null {
  return FIRMAS.find(([, inicio]) => inicio.every((b, i) => bytes[i] === b))?.[0] ?? null;
}
