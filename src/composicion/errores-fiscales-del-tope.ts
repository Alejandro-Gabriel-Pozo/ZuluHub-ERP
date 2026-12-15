import type { CodigoFiscal } from "../capacidades/experiencia/respuesta-fiscal";

/**
 * Los errores del tope de consumidor final sin identificar (PR-VFCP-TOPE-CF, RG 5700/2025) en la tabla de traducción de fiscal. Viven aparte para que `errores-fiscales.ts` no pase el tope de líneas.
 *  - `CONSUMIDOR_FINAL_SOBRE_EL_TOPE`: la persona carga documento y nombre (texto aprobado; el campo que la pantalla marca es el documento del receptor).
 *  - `TOPE_DE_CONSUMIDOR_FINAL_NO_DISPONIBLE`: sin una versión del tope vigente la emisión sin identificar se CIERRA (no se asume «sin tope»). La persona no puede corregirlo: la migración 0153 siembra
 *    la versión 1 y nada se borra, así que solo ocurre con la base rota. Es un defecto del servidor: sale como error inesperado con su referencia `PD-…`.
 */
export const ERRORES_DEL_TOPE = {
  CONSUMIDOR_FINAL_SOBRE_EL_TOPE: "FISCAL_CONSUMIDOR_FINAL_SOBRE_EL_TOPE",
  TOPE_DE_CONSUMIDOR_FINAL_NO_DISPONIBLE: null,
} as const satisfies Readonly<Record<string, CodigoFiscal | null>>;

/** El campo del formulario al que apunta el aviso del tope: el documento de quien compra. */
export const CAMPOS_DEL_TOPE = { CONSUMIDOR_FINAL_SOBRE_EL_TOPE: "receptor.documento" } as const;
