import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos de negocio de «Comprobantes de venta cargados» (ADR-016; CVC-3a): lo ÚNICO que sale hacia la pantalla cuando un caso de uso del módulo no puede completarse por una regla del negocio.
 * Hay cuatro: el genérico «Esta acción no está permitida» (`ventas_cargadas.error.accion_no_permitida`: interfaz sobria, dueño 30/10/2026), el aviso de un punto cuyo número ya es el de un punto del sistema
 * (F8, DEC-CVC-012) y el de un concepto con nombre repetido (maqueta v14, fila 33; DEC-CVC-012) y el de la lista sin sucursal elegida («Elegí una sucursal.», que ya existe). Cómo se llega de un error del módulo a uno de estos lo decide `src/composicion/errores-de-venta-sin-emision.ts`
 * (tabla exhaustiva por tipo: un error nuevo del módulo no compila hasta que se le dé su código).
 *
 * Previene: que un error del módulo sin traducir salga como «inesperado» (con referencia, como si fuera un defecto) o que se invente un texto por cada regla del dominio.
 * Chequeo: `respuesta.test.ts` (todo código tiene su texto) y `errores-de-venta-sin-emision.test.ts` (todo error del módulo se traduce).
 */
export const CLAVES_DE_ERRORES_DE_VENTA_SIN_EMISION = {
  VENTA_SIN_EMISION_ACCION_NO_PERMITIDA: "ventas_cargadas.error.accion_no_permitida",
  VENTA_SIN_EMISION_PUNTO_DEL_SISTEMA: "ventas_cargadas.error.punto_del_sistema",
  VENTA_SIN_EMISION_CONCEPTO_YA_EXISTE: "ventas_cargadas.error.concepto_ya_existe",
  // CVC-3b-2: la lista sin una sucursal con la que mirar; el texto ya existe («Elegí una sucursal.», dueño 29/10/2026), no se suma otro.
  VENTA_SIN_EMISION_SUCURSAL_NO_ELEGIDA: "error.fiscal_sucursal_no_elegida",
} as const satisfies Record<string, ClaveDeTexto>;

export type CodigoDeVentaSinEmision = keyof typeof CLAVES_DE_ERRORES_DE_VENTA_SIN_EMISION;
