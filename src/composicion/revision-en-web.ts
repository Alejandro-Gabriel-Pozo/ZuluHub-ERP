import { armarMarcarRevisada, crearConsultasDeRevision } from "../modulos/revision/publico";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

/** Va junto a la base de la empresa (`web-de-empresas`): «Para revisar» no es un módulo comercial. */
export function armarRevisionEnWeb({ conexiones, reglas }: BaseDeWeb) {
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
