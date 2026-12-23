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
    /**
     * Los rubros de gasto ACTIVOS de la empresa, por nombre, para elegir (guard `rubros_de_gasto.ver`: solo lectura; gerente, administrador y operador, dueño 04/12/2026). Quien lo mira para imputar una
     * salida de dinero no necesita administrarlos. Devuelve solo el id y el nombre; los desactivados no salen.
     */
    /** El nombre de TODOS los rubros (también los desactivados), para nombrar lo ya imputado (lista de movimientos de Caja; `rubros_de_gasto.ver`). Solo el id y el nombre. */
    listarNombresDeRubros(
      contexto: Parameters<Lector>[0],
    ): Promise<RDeConsulta<readonly Readonly<{ id: string; nombre: string }>[]>> {
      return leer(contexto, ["rubros_de_gasto.ver"], async (tx) =>
        (await tx.rubrosDeGasto.listar(contexto.empresaId, true)).map((r) => ({
          id: r.id,
          nombre: r.nombre,
        })),
      );
    },
    listarRubrosActivos(
      contexto: Parameters<Lector>[0],
    ): Promise<RDeConsulta<readonly Readonly<{ id: string; nombre: string }>[]>> {
      return leer(contexto, ["rubros_de_gasto.ver"], async (tx) =>
        (await tx.rubrosDeGasto.listar(contexto.empresaId, false)).map((r) => ({
          id: r.id,
          nombre: r.nombre,
        })),
      );
    },
  };
}
