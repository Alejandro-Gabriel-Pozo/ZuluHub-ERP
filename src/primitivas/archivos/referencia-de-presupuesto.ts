/**
 * Las clases de referencia de un presupuesto (orden de compra y expediente) y el nombre con que se baja su archivo. Vive acá porque lo usan el dominio al guardar y la consulta al descargar.
 */
export const CLASES_DE_REFERENCIA = ["ORDEN_DE_COMPRA", "EXPEDIENTE"] as const;
export type ClaseDeReferencia = (typeof CLASES_DE_REFERENCIA)[number];

export type TipoDeDocumento = "application/pdf" | "image/png" | "image/jpeg";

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
