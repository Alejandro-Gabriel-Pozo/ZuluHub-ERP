import type { RubroDeGasto } from "../persistencia/repositorio-de-rubros-de-gasto";
import { type Lector, type RDeConsulta } from "./comun";

export type { RubroDeGasto };

export function armarConsultasDeRubrosDeGasto(leer: Lector) {
  return {
    /**
     * Los rubros de gasto de la empresa, por nombre, los desactivados incluidos (no se borran: quedan a la vista) (guard `rubros_de_gasto.administrar`). Solo lee; la empresa sale del contexto
     * del servidor y la RLS filtra por ella.
     */
    listarRubrosDeGasto(
      contexto: Parameters<Lector>[0],
    ): Promise<RDeConsulta<readonly RubroDeGasto[]>> {
      return leer(contexto, ["rubros_de_gasto.administrar"], (tx) =>
        tx.rubrosDeGasto.listar(contexto.empresaId, true),
      );
    },
  };
}
