"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  anularCobranzaACuentaDelCliente,
  aplicarSaldoAFavorDelCliente,
  deshacerAplicacionDelCliente,
  deshacerSenaDelCliente,
} from "../../../servidor/saldo-a-favor";

// Las acciones de servidor de «Aplicar saldo a favor» y «Anular cobranza a cuenta» (T1b-2b), expuestas a Next. Finas a propósito (ADR-015, punto 2): lo que hacen vive en `servidor/saldo-a-favor.ts`.
// Escriben dinero y libro: la clave de idempotencia la pone la pantalla por intento y se repite en cada reintento. La empresa y la persona no viajan; los permisos los exige el caso de uso adentro.

type Hecho = Readonly<{ yaExistia: boolean }>;

export async function aplicarSaldoAFavorAccion(pedido: unknown): Promise<Respuesta<Hecho>> {
  return aplicarSaldoAFavorDelCliente(pedido);
}

export async function deshacerAplicacionAccion(pedido: unknown): Promise<Respuesta<Hecho>> {
  return deshacerAplicacionDelCliente(pedido);
}

export async function deshacerSenaAccion(pedido: unknown): Promise<Respuesta<Hecho>> {
  return deshacerSenaDelCliente(pedido);
}

export async function anularCobranzaACuentaAccion(pedido: unknown): Promise<Respuesta<Hecho>> {
  return anularCobranzaACuentaDelCliente(pedido);
}
