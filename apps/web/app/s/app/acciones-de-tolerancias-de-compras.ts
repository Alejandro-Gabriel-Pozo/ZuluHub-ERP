"use server";

import { guardarToleranciasDesdeSuPantalla } from "../../../servidor/tolerancias-de-compras";
import type { ResultadoDeGuardar } from "../../../ui/plantillas/compras/diferencias/FormularioDeTolerancias.cliente";

// La acción de las tolerancias de compras. Fina a propósito (ADR-015): la directiva tiene que ser lo primero del archivo.

export async function guardarToleranciasAccion(
  previo: ResultadoDeGuardar,
  datos: FormData,
): Promise<ResultadoDeGuardar> {
  void previo;
  return guardarToleranciasDesdeSuPantalla(datos);
}
