import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  excesoDeCapacidad,
  nochesEntreFechas,
  type Grupo,
  type ExcesoDeCapacidad,
} from "../dominio/capacidad";
import type { TxDeReservas } from "./contrato";

/** El exceso de capacidad de una estadía (habitación, noches y grupo), leído dentro de la transacción de quien la escribe: es lo que queda en la constancia. No bloquea nada. */
export async function excesoDeLaEstadiaEnTx(
  tx: TxDeReservas,
  empresaId: EmpresaId,
  estadia: Readonly<{ habitacionId: string; entrada: string; salida: string }> & Grupo,
): Promise<ExcesoDeCapacidad | null> {
  const tipos = await tx.habitaciones.tipos(empresaId, estadia.habitacionId);
  const capacidades = await tx.tiposDeHabitacion.capacidadesDe(empresaId, [
    ...new Set(tipos.map((t) => t.tipoId)),
  ]);
  return excesoDeCapacidad(
    nochesEntreFechas(estadia.entrada as FechaCivil, estadia.salida as FechaCivil),
    tipos,
    capacidades,
    estadia,
  );
}
