import { crearCasosDeUsoDeAgencias, crearConsultasDeAgencias } from "../modulos/agencias/publico";
import { perezoso } from "./perezoso";
import { armarWebDeAbonos } from "./web-de-abonos";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeAgencias({ conexiones, reglas }: BaseDeWeb) {
  return {
    /** Agencias y comisiones, cada caso con SU acción (guard primero). El módulo está «en desarrollo»: mientras no se abra, el guard rechaza todo. Sus repositorios llegan en la transacción por `tx-de-modulos.ts`. */
    casosDeUsoDeAgencias: perezoso(() =>
      crearCasosDeUsoDeAgencias({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    consultasDeAgencias: perezoso(() =>
      crearConsultasDeAgencias({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}

/** Abonos y Agencias, juntos: así `web.ts` no crece (su tope solo baja). */
export function armarWebDeAbonosYAgencias(base: BaseDeWeb) {
  return { ...armarWebDeAbonos(base), ...armarWebDeAgencias(base) };
}
