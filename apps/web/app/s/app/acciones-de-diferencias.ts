"use server";

import { resolverLaDiferenciaDesdeLaLista } from "../../../servidor/diferencias";
import type { ResultadoDeResolver } from "../../../ui/plantillas/compras/diferencias/HojaDeResolverDiferencia.cliente";

// La acción de «Diferencias de compra». Fina a propósito (ADR-015): la directiva tiene que ser lo primero del archivo.

export async function resolverDiferenciaAccion(
  diferenciaId: string,
  previo: ResultadoDeResolver,
  datos: FormData,
): Promise<ResultadoDeResolver> {
  void previo;
  return resolverLaDiferenciaDesdeLaLista(diferenciaId, datos);
}
