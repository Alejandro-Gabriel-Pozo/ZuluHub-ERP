import type { DECLARACIONES_DE_CONSULTAS_DE_COMPENSACION } from "../casos-de-uso/declaraciones-de-compensacion";
import {
  armarHojaDeLaCompensacion,
  type DependenciasDeHojaDeCompensacion,
} from "./hoja-de-la-compensacion";

/**
 * Las consultas de la compensación entre las dos cuentas de una parte (D), listas para que la composición las ofrezca. El `satisfies` exige que sean EXACTAMENTE las declaradas en
 * `DECLARACIONES_DE_CONSULTAS_DE_COMPENSACION`: una nueva sin declarar su acción no compila.
 */
export function crearConsultasDeCompensacion(dependencias: DependenciasDeHojaDeCompensacion) {
  return {
    hojaDeLaCompensacion: armarHojaDeLaCompensacion(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES_DE_CONSULTAS_DE_COMPENSACION, unknown>;
}
