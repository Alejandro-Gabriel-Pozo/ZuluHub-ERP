"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  anularElSaldoInicialDelCliente,
  cargarElSaldoInicialDelCliente,
} from "../../../servidor/saldo-inicial";

// Las acciones de «Saldo inicial» (0277), expuestas a Next. Finas a propósito (ADR-015, punto 2). La clave de idempotencia la pone la pantalla por intento y se repite en cada reintento.

type Hecho = Readonly<{ yaExistia: boolean }>;

export async function cargarSaldoInicialAccion(pedido: unknown): Promise<Respuesta<Hecho>> {
  return cargarElSaldoInicialDelCliente(pedido);
}

export async function anularSaldoInicialAccion(pedido: unknown): Promise<Respuesta<Hecho>> {
  return anularElSaldoInicialDelCliente(pedido);
}
