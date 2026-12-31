"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import {
  buscarLosCobrosDeLaPantalla,
  desvincularElCobroDeLaPantalla,
  vincularLosCobrosDeLaPantalla,
} from "../../../servidor/cobros-de-ventas-cargadas";
import type {
  Cubierto,
  FiltroDelSelector,
  PaginaDeCobros,
  ResultadoDeCobros,
  ResultadoDeVinculo,
} from "../../../ui/plantillas/ventas-cargadas/modelo-de-cobros";
import {
  confirmarLaImportacionDeLaPantalla,
  subirElReporteDeLaPantalla,
} from "../../../servidor/importacion-de-comprobantes";
import {
  buscarLosClientesDeLaPantalla,
  buscarLosTicketsDeLaPantalla,
} from "../../../servidor/clientes-de-ventas-cargadas";
import type {
  ResultadoDeConfirmar,
  ResultadoDeSubir,
} from "../../../ui/plantillas/ventas-cargadas/modelo-de-importar-comprobantes";
import {
  anularElComprobanteDeLaPantalla,
  buscarLasFacturasDeLaPantalla,
  cargarElComprobanteDeLaPantalla,
  corregirElComprobanteDeLaPantalla,
  type ConservadosDeLaCorreccion,
  crearElConceptoDeLaPantalla,
  darDeAltaElPuntoDeLaPantalla,
  desactivarElConceptoDeLaPantalla,
  type ResultadoDeCarga,
} from "../../../servidor/ventas-cargadas";

// Las acciones de servidor de las pantallas de «Comprobantes de venta cargados» (CVC-3a-2), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo,
// así que lo que hacen vive en `servidor/ventas-cargadas.ts`. Reciben el estado anterior que pasa `useActionState`. El id del alta (y el emisor), o el concepto y la versión que se vio, los liga la página con `.bind`
// (Next los cifra, no viajan en un campo); la empresa y la persona las decide el servidor.

/** El alta de un punto de venta externo: el id del intento y el emisor los liga la página con `.bind`. */
export async function darDeAltaElPuntoAccion(
  clave: string,
  emisorId: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return darDeAltaElPuntoDeLaPantalla(clave, emisorId, datos);
}

/** El alta de un concepto: el id del intento lo liga la página con `.bind`. */
export async function crearConceptoAccion(
  clave: string,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return crearElConceptoDeLaPantalla(clave, datos);
}

/** Desactivar un concepto: el concepto y la versión que se vio los liga la página con `.bind`. */
export async function desactivarConceptoAccion(
  conceptoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  void datos;
  return desactivarElConceptoDeLaPantalla(conceptoId, versionEsperada);
}

/** La carga de una factura o una nota (CVC-3c-2 y 3c-3): el id del intento (la clave de idempotencia) y la sucursal elegida los liga la página con `.bind`; repetir el envío manda la misma clave y no duplica. */
export async function cargarComprobanteAccion(
  clave: string,
  sucursalElegida: string,
  previo: ResultadoDeCarga,
  datos: FormData,
): Promise<ResultadoDeCarga> {
  void previo;
  return cargarElComprobanteDeLaPantalla(clave, sucursalElegida, datos);
}

/** Busca las facturas que una nota puede corregir (CVC-3c-3): la sucursal la liga la página con `.bind`; solo lee. */
export async function buscarFacturasAccion(
  sucursalElegida: string,
  escrito: string,
): Promise<Awaited<ReturnType<typeof buscarLasFacturasDeLaPantalla>>> {
  return buscarLasFacturasDeLaPantalla(sucursalElegida, escrito);
}

/** El campo «Cliente» (0242): los clientes con cuenta habilitada que coinciden con lo escrito; solo lee. */
export async function buscarClientesAccion(
  escrito: string,
): Promise<Awaited<ReturnType<typeof buscarLosClientesDeLaPantalla>>> {
  return buscarLosClientesDeLaPantalla(escrito);
}

/** Los tickets sin facturar del cliente (0242): la sucursal y el comprobante que se corrige los liga la página con `.bind`; solo lee. */
export async function buscarTicketsAccion(
  sucursalElegida: string,
  exceptoComprobanteId: string | null,
  clienteId: string,
  fecha: string,
): Promise<Awaited<ReturnType<typeof buscarLosTicketsDeLaPantalla>>> {
  return buscarLosTicketsDeLaPantalla(sucursalElegida, exceptoComprobanteId, clienteId, fecha);
}

/** «Ver vista previa» del importador (CVC-7c): la sucursal de trabajo la liga la página con `.bind`; el archivo es lo único que viaja en el formulario. No escribe comprobantes. */
export async function subirReporteAccion(
  sucursalElegida: string | null,
  previo: ResultadoDeSubir,
  datos: FormData,
): Promise<ResultadoDeSubir> {
  void previo;
  return subirElReporteDeLaPantalla(sucursalElegida, datos);
}

/** «Confirmar importación» (CVC-7c): vuelve a recibir el archivo y confirma un lote por punto; la sucursal de trabajo la liga la página con `.bind`. */
export async function confirmarImportacionAccion(
  sucursalElegida: string | null,
  datos: FormData,
): Promise<ResultadoDeConfirmar> {
  return confirmarLaImportacionDeLaPantalla(sucursalElegida, datos);
}

/** Anular un comprobante (CVC-3d-2a): el comprobante y la versión que se vio los liga la página con `.bind`; el motivo viaja en el formulario. */
export async function anularComprobanteAccion(
  comprobanteId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return anularElComprobanteDeLaPantalla(comprobanteId, versionEsperada, datos);
}

/** Corregir una factura (CVC-3d-2b): el comprobante, la versión que se vio, el id del intento (la clave del comprobante nuevo) y lo que el formulario no edita los liga la página con `.bind`; el motivo y los datos viajan en el formulario. */
export async function corregirComprobanteAccion(
  comprobanteId: string,
  versionEsperada: number,
  clave: string,
  conservados: ConservadosDeLaCorreccion,
  previo: ResultadoDeCarga,
  datos: FormData,
): Promise<ResultadoDeCarga> {
  void previo;
  return corregirElComprobanteDeLaPantalla(
    comprobanteId,
    versionEsperada,
    clave,
    conservados,
    datos,
  );
}

/** Los cobros para vincular (CVC-3): la sucursal la liga la página con `.bind`; solo lee. */
export async function buscarCobrosAccion(
  sucursalId: string,
  filtro: FiltroDelSelector,
  despuesDe: PaginaDeCobros["siguiente"],
): Promise<ResultadoDeCobros> {
  return buscarLosCobrosDeLaPantalla(sucursalId, filtro, despuesDe);
}

/** «Vincular» desde el detalle: el comprobante lo liga la página con `.bind`; repetirlo no duplica. */
export async function vincularCobrosAccion(
  comprobanteId: string,
  cobros: readonly Cubierto[],
): Promise<ResultadoDeVinculo> {
  return vincularLosCobrosDeLaPantalla(comprobanteId, cobros);
}

/** «Desvincular»: el comprobante lo liga la página con `.bind`; repetirlo no duplica. */
export async function desvincularCobroAccion(
  comprobanteId: string,
  cobroId: string,
  motivo: string,
): Promise<ResultadoDeVinculo> {
  return desvincularElCobroDeLaPantalla(comprobanteId, cobroId, motivo);
}
