import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { inicioDelDiaEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import type { TurnoDeLaAgenda } from "../persistencia/repositorio-de-agenda";
import type { TxDeReservas } from "./contrato";

/**
 * Los turnos ya dados que siguen en pie por delante, para avisar antes y después de una baja: ni la baja ni desactivar el servicio los cancelan (DEC-RES-215). Con fecha de baja, los que empiezan desde ese día.
 * Una regla para el conteo y para la lista.
 */
export function turnosPendientes(
  tx: TxDeReservas,
  empresaId: EmpresaId,
  de: Readonly<{ recursoId?: string | undefined; servicioId?: string | undefined }>,
  ahora: Date,
  bajaDesde: string | null,
): Promise<readonly TurnoDeLaAgenda[]> {
  return tx.agendaDeTurnos.turnos(empresaId, {
    ...de,
    terminanDespuesDe: ahora,
    empiezanDesde: bajaDesde === null ? undefined : inicioDelDiaEnArgentina(bajaDesde),
  });
}
