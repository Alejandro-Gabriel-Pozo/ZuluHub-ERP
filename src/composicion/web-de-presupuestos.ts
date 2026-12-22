import {
  crearCasosDeUsoDePresupuestos,
  crearConsultasDePresupuestos,
} from "../modulos/presupuestos/publico";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDePresupuestos({ conexiones, reglas }: BaseDeWeb) {
  return {
    /**
     * Presupuestos (P2 y P3): los casos de uso y las consultas, cada uno con SU acción (guard primero). El módulo está «en desarrollo»: mientras no se abra, el guard rechaza todo. Sus repositorios
     * llegan en la transacción por `tx-de-modulos.ts`.
     */
    casosDeUsoDePresupuestos: perezoso(() =>
      crearCasosDeUsoDePresupuestos({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    consultasDePresupuestos: perezoso(() =>
      crearConsultasDePresupuestos({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
