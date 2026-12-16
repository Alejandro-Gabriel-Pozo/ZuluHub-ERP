import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/**
 * Las consultas de las tarifas (T2 de Reservas) y la acción que cada una exige al guard (cruce X1): mirar las tarifas, sus feriados y cotizar es de los tres roles (recepción cotiza al
 * reservar; DEC-RES-055), dentro de las sucursales de su alcance. Solo leen.
 */
export const DECLARACIONES_DE_CONSULTAS_DE_TARIFAS = {
  listarTarifas: { accion: "tarifas.ver" },
  verTarifa: { accion: "tarifas.ver" },
  cotizar: { accion: "tarifas.ver" },
  listarFeriados: { accion: "tarifas.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;
