import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos de negocio de las pantallas de producción (ADR-016): lo ÚNICO que sale hacia la pantalla cuando cancelar o anular una orden no puede
 * completarse por una regla del negocio. El genérico «Esta acción no está permitida» (`lotes.error.sin_permiso`, ya aprobado) y, al cerrar una orden, los dos de la fecha de vencimiento (`lotes.error.vencimiento_*`, ya aprobados): para los demás errores
 * de la orden (`ORDEN_YA_CERRADA`, `ORDEN_CANCELADA`…) no hay texto aprobado y la regla es genérico antes que uno por acción
 * (`CLAUDE.md`, «Interfaz sobria»; E6 §10, D175). Cómo se llega de un error del módulo a este lo decide `src/composicion/errores-de-produccion.ts`.
 *
 * Previene: que un error de producción sin texto aprobado salga crudo a la pantalla o que se invente un texto por cada regla de la orden. Chequeo:
 * `respuesta.test.ts` (todo código tiene su texto) y `errores-de-produccion.test.ts` (todo error del módulo se traduce).
 */
export const CLAVES_DE_ERRORES_DE_PRODUCCION = {
  PRODUCCION_ACCION_NO_PERMITIDA: "lotes.error.sin_permiso",
  // Anular una orden cuyo lote ya se usó en parte: sigue rechazada, diciendo qué pasó y quién lo resuelve (DEC-PRO-116).
  PRODUCCION_PRODUCTO_YA_USADO: "produccion.error.lote_ya_usado",
  // Cerrar una orden con un artículo que lleva control de vencimiento: la fecha ya pasó (texto aprobado de Lotes, control.html fila «Recibir»). La que falta sale con el código compartido `LOTE_VENCIMIENTO_REQUERIDO` (`respuesta-de-stock.ts`): el mismo texto.
  PRODUCCION_VENCIMIENTO_PASADO: "lotes.error.vencimiento_pasado",
  // Encender el stock propio de un plato con cuentas abiertas que lo tienen: la ficha pide confirmar que esas cuentas descontarán el plato y no sus ingredientes (DEC-PRO-004).
  PRODUCCION_CUENTAS_ABIERTAS: "produccion.elaborado.aviso_cuentas_abiertas",
  // Conciliar al reponer (PRO-1): la respuesta no es una cantidad (el 0 incluido) ni «No sé», o viene en la unidad de otra dimensión. Textos aceptados 7 y 8 del brief (orquestador, fila 173, 05/12/2026).
  PRODUCCION_CONCILIACION_INVALIDA: "produccion.error.conciliacion_invalida",
  PRODUCCION_UNIDAD_DE_LA_CONCILIACION: "produccion.error.unidad_de_la_conciliacion",
} as const satisfies Record<string, ClaveDeTexto>;

export type CodigoDeProduccion = keyof typeof CLAVES_DE_ERRORES_DE_PRODUCCION;
