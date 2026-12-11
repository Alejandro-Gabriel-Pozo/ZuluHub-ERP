import { crearCasosDeUsoDeReservas, crearConsultasDeReservas } from "../modulos/reservas/publico";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeReservas({ conexiones, reglas }: BaseDeWeb) {
  return {
    /**
     * Reservas (PR-RES-1): los tipos de habitación y las habitaciones, cada caso de uso con SU acción (guard primero). El módulo nace «en desarrollo»: mientras no se abra, el guard
     * rechaza todo. Sus repositorios llegan en la transacción por `tx-de-modulos.ts`, sobre la misma conexión.
     */
    casosDeUsoDeReservas: perezoso(() =>
      crearCasosDeUsoDeReservas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    consultasDeReservas: perezoso(() =>
      crearConsultasDeReservas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
