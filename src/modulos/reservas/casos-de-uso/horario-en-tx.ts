import type { ContextoOperativo } from "../../../contexto/contexto";
import { avisoDeHorario, type AvisoDeHorario } from "../dominio/aviso-de-horario";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { TxDeReservas } from "./contrato";

export type { AvisoDeHorario };

/** La hora de la habitación contra la de registro; de una cerrada no se lee nada. */
export async function horarioDeLaEstadiaEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
): Promise<AvisoDeHorario | null> {
  if (estadia.estado !== "CONFIRMADA" && estadia.estado !== "EN_CASA") return null;
  const habitacion = await tx.habitaciones.porId(contexto.empresaId, estadia.habitacionId);
  if (habitacion === null) return null;
  const hecha =
    estadia.estado === "EN_CASA"
      ? await tx.estadias.accionHecha(contexto.empresaId, estadia.id)
      : null;
  return avisoDeHorario({
    ...estadia,
    horaEntrada: habitacion.horaEntrada,
    horaSalida: habitacion.horaSalida,
    entradaRegistradaEn: hecha?.hechaEn ?? null,
    ahora: contexto.ahora,
  });
}
