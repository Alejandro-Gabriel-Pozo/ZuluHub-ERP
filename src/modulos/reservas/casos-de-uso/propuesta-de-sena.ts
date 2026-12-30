import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeDesdeJson,
  sumar,
  type Importe,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { horaDelDiaDesdeTexto, minutosDelDia } from "../../../primitivas/tiempo/hora-del-dia";
import { inicioDelDiaEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import { propuestaDeCancelacion, type DestinoDeLoNoDevuelto } from "../dominio/cancelacion";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { TxDeReservas } from "./contrato";

export type TipoDeResolucion = DestinoDeLoNoDevuelto;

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

/** Lo que el sistema propone con lo que queda de una seña, y adónde va. Lo usan la pantalla (para mostrarlo) y el caso de uso (para saber si la persona se aparta): una sola cuenta. */
export async function propuestaDeLaSena(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  sena: Readonly<{ total: ImporteJson; retenido: ImporteJson; aFavor: ImporteJson }>,
  libre: Importe,
): Promise<Readonly<{ importe: Importe; destino: TipoDeResolucion }>> {
  return propuestaDeCancelacion(
    await tx.politicasDeCancelacion.tramosDeLaEstadia(contexto.empresaId, estadia.id),
    await horasDeAviso(tx, contexto, estadia),
    {
      total: importeDesdeJson(sena.total),
      yaResuelto: sumar(importeDesdeJson(sena.retenido), importeDesdeJson(sena.aFavor)),
      libre,
    },
  );
}
