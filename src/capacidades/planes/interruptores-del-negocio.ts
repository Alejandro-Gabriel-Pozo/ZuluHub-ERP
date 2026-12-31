import type { ClaveAccion } from "../modulos/catalogo";
import type { ClavePerilla } from "./perillas";

/**
 * Las funciones del plan que además enciende el propio negocio desde su configuración, con la acción que pide cambiarla (DEC-RES-137). Rigen si el plan las incluye Y están encendidas; sin fila vale
 * `porDefecto`, que declara cada una. Es la MISMA lista cerrada que la política de alta de `interruptor_de_empresa` (0322): sumar una es una migración que la amplía.
 */
export const INTERRUPTORES_DEL_NEGOCIO = {
  // Encendido sin tocarlo: las empresas que ya cobraban señas siguen igual (DEC-RES-155).
  cobro_de_senas: { accion: "reservas.configurar_cobro_de_senas", porDefecto: true },
} as const satisfies Partial<
  Record<ClavePerilla, Readonly<{ accion: ClaveAccion; porDefecto: boolean }>>
>;

export type ClaveDeInterruptor = keyof typeof INTERRUPTORES_DEL_NEGOCIO;

export const CLAVES_DE_INTERRUPTOR = Object.keys(INTERRUPTORES_DEL_NEGOCIO) as ClaveDeInterruptor[];

export const esInterruptorDelNegocio = (clave: string): clave is ClaveDeInterruptor =>
  Object.hasOwn(INTERRUPTORES_DEL_NEGOCIO, clave);
