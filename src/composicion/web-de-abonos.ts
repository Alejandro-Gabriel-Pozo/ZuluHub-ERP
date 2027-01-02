import { crearCasosDeUsoDeAbonos } from "../modulos/abonos/publico";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeAbonos({ conexiones, reglas }: BaseDeWeb) {
  return {
    /** Abonos (alta y baja), con SU acción (guard primero). El módulo está «en desarrollo»: mientras no se abra, el guard rechaza todo. Su repositorio llega en la transacción por `tx-de-modulos.ts`. */
    casosDeUsoDeAbonos: perezoso(() =>
      crearCasosDeUsoDeAbonos({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
