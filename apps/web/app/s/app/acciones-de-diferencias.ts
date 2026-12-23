"use server";

import {
  cambiarLoPedidoDesdeLaLista,
  resolverLaDiferenciaDesdeLaLista,
  vincularDesdeLaDiferencia,
} from "../../../servidor/diferencias";
import type { ResultadoDeResolver } from "../../../ui/plantillas/compras/diferencias/HojaDeResolverDiferencia.cliente";

// Las acciones de «Diferencias de compra». Finas a propósito (ADR-015): la directiva tiene que ser lo primero del archivo.

export async function resolverDiferenciaAccion(
  diferenciaId: string,
  previo: ResultadoDeResolver,
  datos: FormData,
): Promise<ResultadoDeResolver> {
  void previo;
  return resolverLaDiferenciaDesdeLaLista(diferenciaId, datos);
}

export async function vincularDocumentoAccion(
  diferenciaId: string,
  previo: ResultadoDeResolver,
  datos: FormData,
): Promise<ResultadoDeResolver> {
  void previo;
  return vincularDesdeLaDiferencia(diferenciaId, datos);
}

export async function cambiarLoPedidoAccion(
  diferenciaId: string,
  previo: ResultadoDeResolver,
  datos: FormData,
): Promise<ResultadoDeResolver> {
  void previo;
  return cambiarLoPedidoDesdeLaLista(diferenciaId, datos);
}
