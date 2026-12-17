"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  anularLaDevolucionDeLaPantalla,
  cargarLasComprasParaDevolver,
  registrarLaDevolucionDelFormulario,
} from "../../../servidor/devoluciones-al-proveedor";
import type {
  ComprasParaDevolverParaLaPantalla,
  DevolucionRegistradaParaLaPantalla,
} from "../../../servidor/devoluciones-al-proveedor";
import type { ResultadoDeLaDevolucion } from "../../../ui/plantillas/compras/devoluciones/resultado-de-devolucion";

// Las acciones de servidor de «Devoluciones al proveedor» (Compras N4), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que
// hacen vive en `servidor/devoluciones-al-proveedor.ts`. «Devolver» lleva su clave de idempotencia en el pedido (la genera la pantalla por intento). Anular recibe el estado anterior que pasa `useActionState`; la
// devolución la liga la página con `.bind` (Next la cifra): no viaja en un campo. La empresa, la persona y la sucursal no viajan: las decide el servidor. NO redirigen (un `redirect` dentro de una acción pierde el host): la pantalla navega.

export async function registrarDevolucionAccion(
  pedido: unknown,
): Promise<Respuesta<DevolucionRegistradaParaLaPantalla>> {
  return registrarLaDevolucionDelFormulario(pedido);
}

/** Las compras del proveedor elegido con algo por devolver (lectura): para elegir de cuál viene cada producto. Solo informa; el tope lo impone el servidor al guardar. */
export async function comprasParaDevolverAccion(
  pedido: unknown,
): Promise<Respuesta<ComprasParaDevolverParaLaPantalla>> {
  return cargarLasComprasParaDevolver(pedido);
}

export async function anularDevolucionAccion(
  devolucionId: string,
  previo: ResultadoDeLaDevolucion,
  datos: FormData,
): Promise<ResultadoDeLaDevolucion> {
  void previo;
  return anularLaDevolucionDeLaPantalla(devolucionId, datos);
}
