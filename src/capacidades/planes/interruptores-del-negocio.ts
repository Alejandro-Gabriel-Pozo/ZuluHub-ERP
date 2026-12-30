import type { ClaveAccion } from "../modulos/catalogo";
import type { ClavePerilla } from "./perillas";

/**
 * Las funciones del plan que además enciende el propio negocio desde su configuración, con la acción que pide cambiarla (DEC-RES-137). Rigen si el plan las incluye Y el negocio las encendió; sin fila,
 * apagadas. Es la MISMA lista cerrada que la política de alta de `interruptor_de_empresa` (0322): sumar una es una migración que la amplía.
 */
export const INTERRUPTORES_DEL_NEGOCIO = {
  cobro_de_senas: "reservas.configurar_cobro_de_senas",
} as const satisfies Partial<Record<ClavePerilla, ClaveAccion>>;

export type ClaveDeInterruptor = keyof typeof INTERRUPTORES_DEL_NEGOCIO;

export const CLAVES_DE_INTERRUPTOR = Object.keys(INTERRUPTORES_DEL_NEGOCIO) as ClaveDeInterruptor[];

export const esInterruptorDelNegocio = (clave: string): clave is ClaveDeInterruptor =>
  Object.hasOwn(INTERRUPTORES_DEL_NEGOCIO, clave);
