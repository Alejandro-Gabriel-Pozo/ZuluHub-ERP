import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/** Las consultas de «Para revisar» y la acción que cada una exige al guard (cruce X1 de ADR-003). */
export const DECLARACIONES_DE_CONSULTAS = {
  paraRevisar: { accion: "para_revisar.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;
