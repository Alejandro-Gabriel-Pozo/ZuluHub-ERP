import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos propios de las pantallas de Presupuestos (ADR-016). Hoy uno: el almacén de archivos falta o falla (adjuntos, firma y PDF). Lo demás que no sea un motivo del guard sale con el
 * genérico hasta que tenga texto aprobado. Cómo se llega de un error del módulo a este código lo decide `src/composicion/presupuestos-web.ts`.
 */
export const CLAVES_DE_ERRORES_DE_PRESUPUESTOS = {
  PRESUPUESTOS_ADJUNTOS_NO_DISPONIBLES: "presupuestos.error.adjuntos_no_disponibles",
} as const satisfies Record<string, ClaveDeTexto>;

export type CodigoDePresupuestos = keyof typeof CLAVES_DE_ERRORES_DE_PRESUPUESTOS;
