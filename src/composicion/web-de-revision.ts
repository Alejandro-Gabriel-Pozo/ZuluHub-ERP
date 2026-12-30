import { crearConsultasDeRevision } from "../modulos/revision/publico";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeRevision({ conexiones, reglas }: BaseDeWeb) {
  return {
    /** «Para revisar»: las excepciones que quedan en la auditoría. Solo lee. */
    consultasDeRevision: perezoso(() =>
      crearConsultasDeRevision({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
