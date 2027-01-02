import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos de las pantallas de Agencias y comisiones (ADR-016; DEC-RES-221): cada situación dice su salida (DEC-PAN-138); cualquier otro error del módulo sale con el genérico. Se suman a los
 * de Reservas (`respuesta-de-reservas.ts`) para que el catálogo central no crezca.
 */
export const CLAVES_DE_ERRORES_DE_AGENCIAS = {
  AGENCIAS_REPETIDA: "agencias.error.repetida",
  AGENCIAS_INACTIVA: "agencias.error.inactiva",
  AGENCIAS_PORCENTAJE: "agencias.error.porcentaje",
  AGENCIAS_CAMBIO: "agencias.error.cambio",
  AGENCIAS_RESERVA_NO_VIGENTE: "agencias.error.reserva_no_vigente",
  AGENCIAS_LIQUIDADA: "agencias.error.liquidada",
  AGENCIAS_SIN_HABITACIONES: "agencias.error.sin_habitaciones",
  AGENCIAS_YA_LIQUIDADA: "agencias.error.ya_liquidada",
  AGENCIAS_SIN_PRECIO: "agencias.error.sin_precio",
  AGENCIAS_IMPORTE_CAMBIO: "agencias.error.importe_cambio",
  AGENCIAS_MOTIVO: "agencias.error.motivo",
} as const satisfies Record<string, ClaveDeTexto>;
