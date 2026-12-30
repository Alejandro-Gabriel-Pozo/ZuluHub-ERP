"use server";

import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  anularLaConciliacionDeLaPantalla,
  anularLaFacturaDesdeSuFicha,
  conciliarLaFacturaDelFormulario,
  registrarLaFacturaDelFormulario,
  tomarElCostoDelFormulario,
  corregirElCostoDelFormulario,
} from "../../../servidor/facturas";
import type {
  CostoTomadoParaLaPantalla,
  FacturaConciliadaParaLaPantalla,
  FacturaRegistradaParaLaPantalla,
} from "../../../servidor/facturas";
import type { ResultadoDeAnularFactura } from "../../../ui/plantillas/compras/facturas/HojaDeAnularFactura.cliente";
import type { ResultadoDeLaFactura } from "../../../ui/plantillas/compras/facturas/resultado-de-factura";

// Las acciones de servidor de «Facturas» (Compras 4), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que hacen vive en
// `servidor/facturas.ts`. «Cargar factura» y «Confirmar conciliación» llevan su clave de idempotencia en el pedido (la genera la pantalla por intento). Anular una conciliación recibe el estado anterior que pasa
// `useActionState`; la factura y la conciliación las liga la página con `.bind` (Next las cifra): no viajan en un campo. La empresa y la persona no viajan: las decide el servidor. NO redirigen (un `redirect`
// dentro de una acción pierde el host): la pantalla navega.

export async function registrarFacturaAccion(
  pedido: unknown,
): Promise<Respuesta<FacturaRegistradaParaLaPantalla>> {
  return registrarLaFacturaDelFormulario(pedido);
}

export async function conciliarFacturaAccion(
  pedido: unknown,
): Promise<Respuesta<FacturaConciliadaParaLaPantalla>> {
  return conciliarLaFacturaDelFormulario(pedido);
}

export async function anularConciliacionAccion(
  comprobanteId: string,
  conciliacionId: string,
  previo: ResultadoDeLaFactura,
  datos: FormData,
): Promise<ResultadoDeLaFactura> {
  void previo;
  void datos;
  return anularLaConciliacionDeLaPantalla(comprobanteId, conciliacionId);
}

/** «Tomar el costo de la factura»: el pedido lleva su clave de idempotencia (la genera la pantalla por intento), la recepción y la línea; el precio no viaja. */
export async function tomarElCostoAccion(
  pedido: unknown,
): Promise<Respuesta<CostoTomadoParaLaPantalla>> {
  return tomarElCostoDelFormulario(pedido);
}

/** «Corregir» el costo de lo recibido: el pedido lleva su clave de idempotencia, la línea, las correcciones que se vieron, el precio y el motivo. */
export async function corregirElCostoAccion(
  pedido: unknown,
): Promise<Respuesta<CostoTomadoParaLaPantalla>> {
  return corregirElCostoDelFormulario(pedido);
}

export async function anularFacturaAccion(
  comprobanteId: string,
  previo: ResultadoDeAnularFactura,
  datos: FormData,
): Promise<ResultadoDeAnularFactura> {
  void previo;
  return anularLaFacturaDesdeSuFicha(comprobanteId, datos);
}
