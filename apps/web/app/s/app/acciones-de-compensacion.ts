"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  anularLaCompensacionDeLaParte,
  compensarLasCuentasDeLaParte,
  type ResultadoDeCompensarLasCuentas,
} from "../../../servidor/compensacion";

// Las acciones de servidor de «Compensar cuentas» (D), expuestas a Next. Finas a propósito (ADR-015, punto 2): lo que hacen vive en `servidor/compensacion.ts`.
// Escriben dinero y libro: la clave de idempotencia la pone la pantalla al abrir el formulario y se repite en cada reintento. La empresa y la persona no viajan; los permisos los exige el caso de uso adentro.

type Hecho = Readonly<{ yaExistia: boolean }>;

export async function compensarCuentasAccion(
  pedido: unknown,
): Promise<Respuesta<ResultadoDeCompensarLasCuentas>> {
  return compensarLasCuentasDeLaParte(pedido);
}

export async function anularCompensacionAccion(pedido: unknown): Promise<Respuesta<Hecho>> {
  return anularLaCompensacionDeLaParte(pedido);
}
