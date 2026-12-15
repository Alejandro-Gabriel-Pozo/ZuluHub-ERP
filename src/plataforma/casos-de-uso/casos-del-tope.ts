import type { DeclaracionDeAccionDePlataforma } from "../consultas/declaraciones";
import {
  DECLARACION_DE_CARGAR_TOPE_DE_CONSUMIDOR_FINAL,
  armarCargarTopeDeConsumidorFinal,
  type DependenciasDelTope,
} from "./cargar-tope-de-consumidor-final";

/**
 * Los casos de uso de plataforma sobre el tope de consumidor final sin identificar (PR-VFCP-TOPE-CF, DEC-FIS-001) y qué exige cada uno al guard (cruce X1 de ADR-003).
 * Uno solo: cargar una versión o anular una mal cargada. Pasa por el guard: no es `sinGuard`. La consola de este tope todavía no existe; el servidor lee el tope por dentro.
 */
export const DECLARACIONES_DEL_TOPE = {
  cargarTopeDeConsumidorFinal: DECLARACION_DE_CARGAR_TOPE_DE_CONSUMIDOR_FINAL,
} as const satisfies Record<string, DeclaracionDeAccionDePlataforma>;

/** El `satisfies` exige que sean EXACTAMENTE los que declara `DECLARACIONES_DEL_TOPE`: uno nuevo sin declarar, o una declaración sin caso de uso, no compila. */
export function crearCasosDeUsoDelTope(dependencias: DependenciasDelTope) {
  return {
    cargarTopeDeConsumidorFinal: armarCargarTopeDeConsumidorFinal(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES_DEL_TOPE, unknown>;
}

export type CasosDeUsoDelTope = ReturnType<typeof crearCasosDeUsoDelTope>;
