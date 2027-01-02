import { armarCambiarAgencia, armarDarDeAltaAgencia } from "./agencias";
import { armarPonerAgencia, armarQuitarAgencia } from "./asignaciones";
import type { DependenciasDeAgencias } from "./contrato";
import type { DECLARACIONES } from "./declaraciones";
import { armarAnularLiquidacion, armarLiquidar } from "./liquidaciones";

export function crearCasosDeUsoDeAgencias(dependencias: DependenciasDeAgencias) {
  const casos = {
    darDeAltaAgencia: armarDarDeAltaAgencia(dependencias),
    cambiarAgencia: armarCambiarAgencia(dependencias),
    ponerAgencia: armarPonerAgencia(dependencias),
    quitarAgencia: armarQuitarAgencia(dependencias),
    liquidar: armarLiquidar(dependencias),
    anularLiquidacion: armarAnularLiquidacion(dependencias),
  };
  return casos satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeAgencias = ReturnType<typeof crearCasosDeUsoDeAgencias>;
