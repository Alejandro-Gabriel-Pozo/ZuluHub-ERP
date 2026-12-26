import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/** Las consultas del salón (ADR-005; E7 §3.6) y la acción que cada una exige al guard (cruce X1). Mirar mesas es de los tres roles (`mesas.ver`). */
export const DECLARACIONES_DE_CONSULTAS = {
  listarMesas: { accion: "mesas.ver" },
  figurasDelPlano: { accion: "mesas.ver" },
  mapaDeMesas: { accion: "mesas.ver" },
  fichaDeMesa: { accion: "mesas.ver" },
  capacidadDelSalon: { accion: "mesas.ver" },
  numerosDeMesaDeCuentas: { accion: "mesas.ver" },
  // Reporte de cuentas cerradas sin consumo (DEC-SAL-021): lo ve quien puede cerrarlas.
  cerradasSinConsumo: { accion: "salon.cerrar_sin_consumo" },
  // La pregunta la ficha de un ticket antes de anularlo (DEC-VEN-155).
  esParteDeMesaDividida: { accion: "mesas.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;
