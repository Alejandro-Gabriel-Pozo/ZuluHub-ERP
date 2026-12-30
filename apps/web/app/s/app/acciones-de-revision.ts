"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { marcarRevisada } from "../../../servidor/para-revisar";

export async function marcarRevisadaAccion(
  sucursalId: string,
  id: string,
  revisada: boolean,
  numeroVisto: number,
  claveIdempotencia: string,
  previo: ResultadoDeAccion,
): Promise<ResultadoDeAccion> {
  void previo;
  return marcarRevisada({ sucursalId, id, revisada, numeroVisto, claveIdempotencia });
}
