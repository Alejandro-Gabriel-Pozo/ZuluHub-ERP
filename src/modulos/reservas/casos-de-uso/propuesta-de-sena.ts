import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Importe } from "../../../primitivas/dinero/importe";
import { horaDelDiaDesdeTexto, minutosDelDia } from "../../../primitivas/tiempo/hora-del-dia";
import { inicioDelDiaEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import { POLITICA_DE_CANCELACION_DE_FABRICA, retencionPropuesta } from "../dominio/cancelacion";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { TxDeReservas } from "./contrato";

export type TipoDeResolucion = "RETENCION" | "A_FAVOR";

const HORA_EN_MS = 60 * 60 * 1000;

/** Las horas de aviso: de la cancelación a la hora de entrada de la habitación, en hora de Argentina. No presentarse no avisó nada. */
async function horasDeAviso(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
): Promise<number> {
  if (estadia.estado !== "CANCELADA") return 0;
  const cancelada = await tx.estadias.canceladaEn(contexto.empresaId, estadia.id);
  const habitacion = await tx.habitaciones.porId(contexto.empresaId, estadia.habitacionId);
  const hora = habitacion === null ? null : horaDelDiaDesdeTexto(habitacion.horaEntrada);
  if (cancelada === null || hora === null || !hora.ok) {
    throw new Error("invariante rota: una cancelada sin cuándo o sin hora de entrada");
  }
  const entrada =
    inicioDelDiaEnArgentina(estadia.entrada).getTime() + minutosDelDia(hora.valor) * 60_000;
  return (entrada - cancelada.getTime()) / HORA_EN_MS;
}

/** Lo que el sistema propone retener de lo que queda de una seña. Lo usan la pantalla (para mostrarlo) y el caso de uso (para saber si la persona se aparta): una sola cuenta. */
export async function propuestaDeRetencion(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  libre: Importe,
): Promise<Importe> {
  return retencionPropuesta(
    POLITICA_DE_CANCELACION_DE_FABRICA,
    await horasDeAviso(tx, contexto, estadia),
    libre,
  );
}
