import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * Las imágenes de la plantilla (cabecera y firma). El tipo sale de los BYTES (la firma del formato), nunca del nombre ni de lo que declare el navegador. Solo PNG y JPG, que son los que el PDF
 * sabe dibujar. Los topes los repite la base (0223). Puro.
 */
export const CLASES_DE_IMAGEN = ["CABECERA", "FIRMA"] as const;
export type ClaseDeImagen = (typeof CLASES_DE_IMAGEN)[number];

export const TOPE_DE_BYTES_DE_IMAGEN: Readonly<Record<ClaseDeImagen, number>> = {
  CABECERA: 1_048_576,
  FIRMA: 307_200,
};

export type TipoDeImagen = "image/png" | "image/jpeg";

const FIRMAS: readonly (readonly [TipoDeImagen, readonly number[]])[] = [
  ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ["image/jpeg", [0xff, 0xd8, 0xff]],
];

export function tipoDeImagenDe(
  bytes: Uint8Array,
  clase: ClaseDeImagen,
): Resultado<TipoDeImagen, "IMAGEN_INVALIDA"> {
  if (bytes.length > TOPE_DE_BYTES_DE_IMAGEN[clase]) return err("IMAGEN_INVALIDA");
  // Vacío o más corto que la firma: no coincide con ninguna.
  const hallado = FIRMAS.find(([, inicio]) => inicio.every((b, i) => bytes[i] === b));
  return hallado === undefined ? err("IMAGEN_INVALIDA") : ok(hallado[0]);
}
