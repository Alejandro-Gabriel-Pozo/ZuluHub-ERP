import { crearResolucionDeSenaDeReservas } from "./resolucion-de-sena-de-reservas";
import {
  armarCargarPoliticaDeCancelacion,
  crearCasosDeUsoDeReservas,
  crearConsultasDeReservas,
} from "../modulos/reservas/publico";
import { crearCasosDeUsoDeTarifas, crearConsultasDeTarifas } from "../modulos/tarifas/publico";
import { crearAnulacionDeCobroDeReservas } from "./anulacion-de-cobro-de-reservas";
import { crearCobroDeReservas } from "./cobro-de-reservas";
import { crearVerLasCuentasAbiertas } from "./cuentas-abiertas";
import { crearDevolucionDeCobroDeReservas } from "./devolucion-de-cobro-de-reservas";
import { crearVerElFolio } from "./folio-de-la-estadia";
import { perezoso } from "./perezoso";
import { crearSentarReservasDeMesa } from "./sentar-reservas-de-mesa";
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
    /** Sentar una reserva de mesa y deshacerlo. */
    sentarReservasDeMesa: perezoso(() =>
      crearSentarReservasDeMesa({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /** La seña de una estadía («Registrar cobro»). */
    cobroDeReservas: perezoso(() =>
      crearCobroDeReservas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /** Anular una seña mal cargada, desde la cuenta de la estadía. */
    anulacionDeCobroDeReservas: perezoso(() =>
      crearAnulacionDeCobroDeReservas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /** Devolver una seña, total o en partes, desde la cuenta de la estadía. */
    devolucionDeCobroDeReservas: perezoso(() =>
      crearDevolucionDeCobroDeReservas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /** Retener la seña de una cancelada o dejarla a favor, y anular esa resolución. */
    resolucionDeSenaDeReservas: perezoso(() =>
      crearResolucionDeSenaDeReservas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /** La política de cancelación de una sucursal (0313): cargar una versión nueva. */
    politicaDeCancelacion: perezoso(() => ({
      cargarPoliticaDeCancelacion: armarCargarPoliticaDeCancelacion({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
      }),
    })),
    /** Por qué la cuenta de una estadía sigue abierta. */
    folioDeLaEstadia: perezoso(() =>
      crearVerElFolio({ transacciones: () => conexiones.transaccionesDeApp(), reglas }),
    ),
    /** «Cuentas abiertas»: las que salieron y deben algo. */
    cuentasAbiertas: perezoso(() =>
      crearVerLasCuentasAbiertas({ transacciones: () => conexiones.transaccionesDeApp(), reglas }),
    ),
    consultasDeReservas: perezoso(() =>
      crearConsultasDeReservas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /**
     * Las tarifas (T2 de Reservas): módulo de código propio (D-32) con las acciones del módulo «Reservas», que nace «en desarrollo»: mientras no se abra, el guard rechaza todo. Sus
     * repositorios llegan en la transacción por `tx-de-modulos.ts`.
     */
    casosDeUsoDeTarifas: perezoso(() =>
      crearCasosDeUsoDeTarifas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    consultasDeTarifas: perezoso(() =>
      crearConsultasDeTarifas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
