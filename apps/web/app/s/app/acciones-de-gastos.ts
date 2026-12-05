"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { FacturaCotizadaParaLaPantalla } from "../../../servidor/comprar";
import {
  ajustarLaImputacionDelFormulario,
  anularElGastoDeLaPantalla,
  anularLaMarcaDeLaPantalla,
  cotizarElGastoDelFormulario,
  marcarLaSalidaDeLaPantalla,
  registrarElGastoDelFormulario,
} from "../../../servidor/gastos";
import type {
  GastoAjustadoParaLaPantalla,
  GastoRegistradoParaLaPantalla,
  ResultadoDeAnularElGasto,
} from "../../../servidor/gastos";

// Las acciones de servidor de «Gastos» (Compras GS-2), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que hacen vive en
// `servidor/gastos.ts`. «Nuevo gasto» lleva su clave de idempotencia en el pedido (la genera la pantalla por intento). La empresa y la persona no viajan: las decide el servidor. NO redirigen (un `redirect` dentro de
// una acción pierde el host): la pantalla navega. Buscar proveedores y agregar uno son las de «Nueva compra» (`acciones-de-comprar.ts`): una regla, un lugar.

export async function registrarGastoAccion(
  pedido: unknown,
): Promise<Respuesta<GastoRegistradoParaLaPantalla>> {
  return registrarElGastoDelFormulario(pedido);
}

export async function cotizarGastoAccion(
  gasto: unknown,
): Promise<Respuesta<FacturaCotizadaParaLaPantalla>> {
  return cotizarElGastoDelFormulario(gasto);
}

export async function ajustarImputacionAccion(
  pedido: unknown,
): Promise<Respuesta<GastoAjustadoParaLaPantalla>> {
  return ajustarLaImputacionDelFormulario(pedido);
}

export async function anularGastoAccion(
  comprobanteId: string,
  previo: unknown,
  datos: FormData,
): Promise<ResultadoDeAnularElGasto> {
  void previo;
  return anularElGastoDeLaPantalla(comprobanteId, datos);
}

// «Esa salida ya tiene factura» (GS-MARCA): el gasto, la salida o la marca y la clave del envío los liga la página con `.bind` (la clave cambia con cada lectura de la ficha); la pantalla manda solo el motivo.
export async function marcarSalidaAccion(
  comprobanteId: string,
  salidaId: string,
  clave: string,
  previo: unknown,
  datos: FormData,
): Promise<ResultadoDeAnularElGasto> {
  void previo;
  return marcarLaSalidaDeLaPantalla(comprobanteId, salidaId, clave, datos);
}

export async function anularMarcaAccion(
  comprobanteId: string,
  marcaId: string,
  clave: string,
  previo: unknown,
  datos: FormData,
): Promise<ResultadoDeAnularElGasto> {
  void previo;
  return anularLaMarcaDeLaPantalla(comprobanteId, marcaId, clave, datos);
}
