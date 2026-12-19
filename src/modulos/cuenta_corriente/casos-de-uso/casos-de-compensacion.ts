import { armarAnularCompensacion } from "./anular-compensacion";
import {
  armarCompensarCuentas,
  type DependenciasDeCompensacion,
  type TxDeCompensacion,
} from "./compensar-cuentas";
import type { DECLARACIONES_DE_COMPENSACION } from "./declaraciones-de-compensacion";

/**
 * Los casos de uso de la compensación entre las dos cuentas de una parte (C), listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que declara
 * `DECLARACIONES_DE_COMPENSACION`: uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeCompensacion<Tx extends TxDeCompensacion>(
  dependencias: DependenciasDeCompensacion<Tx>,
) {
  return {
    compensarCuentas: armarCompensarCuentas(dependencias),
    anularCompensacion: armarAnularCompensacion(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES_DE_COMPENSACION, unknown>;
}
