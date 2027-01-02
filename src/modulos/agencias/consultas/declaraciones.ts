import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/**
 * Las consultas de Agencias y la acción que cada una exige al guard (cruce X1). Quien solo puede poner la agencia (recepción) ve nombres, nunca porcentajes ni importes: eso lo decide el SERVIDOR
 * (`agenciasDeLaReserva` vuelve a preguntar por `agencias.ver` antes de incluirlos; DEC-RES-242). Solo leen.
 */
export const DECLARACIONES_DE_CONSULTAS_DE_AGENCIAS = {
  listarAgencias: { accion: "agencias.ver" },
  agenciasParaElegir: { accion: "agencias.asignar" },
  agenciasDeLaReserva: { accion: "agencias.asignar" },
  pendientesDeLiquidar: { accion: "agencias.liquidar" },
  listarLiquidaciones: { accion: "agencias.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;
