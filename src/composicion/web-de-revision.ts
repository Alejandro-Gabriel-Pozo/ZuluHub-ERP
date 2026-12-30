import { armarMarcarRevisada, crearConsultasDeRevision } from "../modulos/revision/publico";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeRevision({ conexiones, reglas }: BaseDeWeb) {
  return {
    /** Marcar y desmarcar como revisada una excepción. */
    casosDeUsoDeRevision: perezoso(() => ({
      marcarRevisada: armarMarcarRevisada({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
      }),
    })),
    /** «Para revisar»: las excepciones que quedan en la auditoría. Solo lee. */
    consultasDeRevision: perezoso(() =>
      crearConsultasDeRevision({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
