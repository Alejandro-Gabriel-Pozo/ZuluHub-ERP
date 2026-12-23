import { TOPE_DE_BYTES_DE_ARCHIVO_DE_FORMULARIO } from "../../../primitivas/archivos/tope-de-formulario";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { tipoPorSusBytes, type TipoDeImagen } from "./imagen-de-plantilla";

/**
 * La ORDEN DE COMPRA y el EXPEDIENTE de un presupuesto (0225; dueño: «orden de compra por archivo adjunto o confirmación y lo mismo el expediente»): no son un texto escrito. Puro.
 */
export const CLASES_DE_REFERENCIA = ["ORDEN_DE_COMPRA", "EXPEDIENTE"] as const;
export type ClaseDeReferencia = (typeof CLASES_DE_REFERENCIA)[number];

/** `SIN_CARGAR` es lo que queda al quitar. */
export const SITUACIONES_DE_REFERENCIA = ["ARCHIVO", "CONFIRMADA", "SIN_CARGAR"] as const;
export type SituacionDeReferencia = (typeof SITUACIONES_DE_REFERENCIA)[number];

export type TipoDeDocumento = TipoDeImagen | "application/pdf";

/** `%PDF-` */
const COMIENZO_DE_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];

/** El tipo sale de los BYTES, nunca del nombre ni de lo que declare el navegador. */
export function tipoDeDocumentoDe(
  bytes: Uint8Array,
): Resultado<TipoDeDocumento, "ARCHIVO_INVALIDO"> {
  if (bytes.length > TOPE_DE_BYTES_DE_ARCHIVO_DE_FORMULARIO) return err("ARCHIVO_INVALIDO");
  if (COMIENZO_DE_PDF.every((b, i) => bytes[i] === b)) return ok("application/pdf");
  const imagen = tipoPorSusBytes(bytes);
  return imagen === null ? err("ARCHIVO_INVALIDO") : ok(imagen);
}

const EXTENSIONES: Readonly<Record<TipoDeDocumento, string>> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
};

/** El nombre con que se baja: lo pone el sistema (el original no se guarda). */
export const nombreDeDescarga = (
  clase: ClaseDeReferencia,
  numeroDePresupuesto: number,
  tipo: TipoDeDocumento,
): string =>
  `${clase === "ORDEN_DE_COMPRA" ? "Orden-de-compra" : "Expediente"}-${numeroDePresupuesto}.${EXTENSIONES[tipo]}`;
