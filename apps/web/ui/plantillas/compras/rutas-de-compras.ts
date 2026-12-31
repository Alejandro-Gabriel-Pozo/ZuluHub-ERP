/**
 * Las direcciones de «Compras» (Compras PR 3): la lista y la ficha de una compra. El id de la ficha es un UUID que sale de la consulta del servidor, nunca de un texto libre.
 * Las direcciones del filtro y de «Página siguiente» se arman acá, una sola vez: lo que la dirección lleva es lo que el servidor aplicó (`entradas-de-compras.ts`), no lo que se tipeó.
 */

import { direccionConCursor } from "../../patrones/paginacion-por-cursor";

export const RUTA_DE_COMPRAS = "/compras";

export const RUTA_DEL_NIVEL_DE_COMPRAS = `${RUTA_DE_COMPRAS}/nivel`;
/** «Rubros de gasto» (Compras GS-1): la lista, el alta y desactivar, en una sola pantalla. */
export const RUTA_DE_RUBROS_DE_GASTO = `${RUTA_DE_COMPRAS}/rubros-de-gasto`;
export const RUTA_DE_PEDIDOS_DE_PAGO = `${RUTA_DE_COMPRAS}/pedidos-de-pago`;
export const rutaDelPedidoDePago = (pedidoId: string): string =>
  `${RUTA_DE_PEDIDOS_DE_PAGO}/${encodeURIComponent(pedidoId)}`;
export const rutaDelPdfDelPedido = (pedidoId: string): string =>
  `${rutaDelPedidoDePago(pedidoId)}/pdf`;
export const RUTA_DEL_DESTINATARIO_DE_PEDIDOS = `${RUTA_DE_COMPRAS}/pedidos-de-pago/destinatario`;
export const RUTA_DE_RESPUESTAS_DE_PEDIDOS = `${RUTA_DE_COMPRAS}/pedidos-de-pago/respuestas`;
export const RUTA_DE_GASTOS = `${RUTA_DE_COMPRAS}/gastos`;
/** «Libro IVA Compras» (PR-LIVA-1): la pantalla y su descarga de Excel. */
export const RUTA_DEL_LIBRO_IVA = `${RUTA_DE_COMPRAS}/libro-iva`;
export const RUTA_DE_EXPORTAR_EL_LIBRO_IVA = `${RUTA_DEL_LIBRO_IVA}/exportar`;
/** «Gasto por rubro y sucursal» (GS-4): la pantalla y su descarga de Excel. */
export const RUTA_DEL_GASTO_POR_RUBRO = `${RUTA_DE_COMPRAS}/gasto-por-rubro`;
export const RUTA_DE_EXPORTAR_EL_GASTO_POR_RUBRO = `${RUTA_DEL_GASTO_POR_RUBRO}/exportar`;
export const RUTA_DE_NUEVO_GASTO = `${RUTA_DE_GASTOS}/nuevo`;
export const rutaDelGasto = (comprobanteId: string): string =>
  `${RUTA_DE_GASTOS}/${encodeURIComponent(comprobanteId)}`;
/** «Ajustar imputación» de un gasto (GS-3): el reparto por sucursal con motivo. */
export const rutaDeAjustarLaImputacion = (comprobanteId: string): string =>
  `${rutaDelGasto(comprobanteId)}/ajustar`;
/** La lista de gastos; con cursor, la página que sigue (lo único que la dirección aporta). */
export const direccionDeLaListaDeGastos = (despues: string | null): string =>
  direccionConCursor(RUTA_DE_GASTOS, despues);
/** «Retenciones con datos incompletos» (Compras CP-2c-2): el listado del período (desde, hasta) y su página siguiente. */
export const RUTA_DE_RETENCIONES_INCOMPLETAS = `${RUTA_DE_COMPRAS}/retenciones-incompletas`;
export const direccionDeLasRetencionesIncompletas = (
  periodo: Readonly<{ desde: string; hasta: string }>,
  despues: string | null,
): string =>
  `${RUTA_DE_RETENCIONES_INCOMPLETAS}?${new URLSearchParams([
    ["desde", periodo.desde],
    ["hasta", periodo.hasta],
    ...(despues === null ? [] : [["despues", despues] as [string, string]]),
  ]).toString()}`;
/** «Nueva compra» (Compras PR 6b). */
export const RUTA_DE_NUEVA_COMPRA = `${RUTA_DE_COMPRAS}/nueva`;

/** La descarga del archivo de compras (Excel) del período aplicado en la lista. */
const RUTA_DE_EXPORTAR_COMPRAS = `${RUTA_DE_COMPRAS}/exportar`;

/** «Recepciones» (Compras 4, recepción separada): la lista, «Recibir» y el detalle de una recepción. El id del detalle es un UUID que sale de la consulta del servidor, nunca de un texto libre. */
export const RUTA_DE_RECEPCIONES = `${RUTA_DE_COMPRAS}/recepciones`;
export const RUTA_DE_RECIBIR = `${RUTA_DE_RECEPCIONES}/recibir`;
export const rutaDeLaRecepcion = (recepcionId: string): string =>
  `${RUTA_DE_RECEPCIONES}/${recepcionId}`;

/** La lista de recepciones; con cursor, la página que sigue (lo único que la dirección aporta: la sucursal la pone el servidor). */
export const direccionDeLaListaDeRecepciones = (despues: string | null): string =>
  direccionConCursor(RUTA_DE_RECEPCIONES, despues);

/** «Órdenes de compra» (N4): la lista, «Nueva orden» y el detalle. El id del detalle es un UUID que sale de la consulta del servidor, nunca de un texto libre. */
export const RUTA_DE_ORDENES = `${RUTA_DE_COMPRAS}/ordenes`;
export const RUTA_DE_NUEVA_ORDEN = `${RUTA_DE_ORDENES}/nueva`;
export const rutaDeLaOrden = (ordenId: string): string => `${RUTA_DE_ORDENES}/${ordenId}`;
/** «Recibir» contra una orden pedida: el mismo formulario de recibir, con la orden (un UUID del servidor) en la dirección. */
export const rutaDeRecibirContraLaOrden = (ordenId: string): string =>
  `${RUTA_DE_RECIBIR}?orden=${ordenId}`;

/** La lista de órdenes; con cursor, la página que sigue (lo único que la dirección aporta). */
export const direccionDeLaListaDeOrdenes = (despues: string | null): string =>
  direccionConCursor(RUTA_DE_ORDENES, despues);

/** «Facturas» (Compras 4, la factura de la empresa y su conciliación): la lista, «Cargar factura», el detalle y «Conciliar». El id es un UUID que sale de la consulta del servidor, nunca de un texto libre. */
export const RUTA_DE_FACTURAS = `${RUTA_DE_COMPRAS}/facturas`;
export const RUTA_DE_SIN_CONFIRMAR = `${RUTA_DE_FACTURAS}/sin-confirmar`;
export const RUTA_DE_CARGAR_FACTURA = `${RUTA_DE_FACTURAS}/nueva`;
export const rutaDeLaFactura = (comprobanteId: string): string =>
  `${RUTA_DE_FACTURAS}/${comprobanteId}`;
export const rutaDeConciliar = (comprobanteId: string): string =>
  `${rutaDeLaFactura(comprobanteId)}/conciliar`;

/** «Notas de la factura» (NOTAS-2c-1) y «Cargar una nota del proveedor» de crédito o de débito: la factura sale de la consulta del servidor y la clase es una de dos palabras fijas, nunca un texto libre. */
export const rutaDeLasNotas = (comprobanteId: string): string =>
  `${rutaDeLaFactura(comprobanteId)}/notas`;
/** «Notas de crédito» (lista de la empresa): con cursor, la página que sigue (lo único que la dirección aporta). */
export const RUTA_DE_NOTAS = `${RUTA_DE_COMPRAS}/notas`;
export const direccionDeLaListaDeNotas = (despues: string | null): string =>
  direccionConCursor(RUTA_DE_NOTAS, despues);
export type ClaseDeNotaParaLaRuta = "credito" | "debito";
export const rutaDeCargarNota = (comprobanteId: string, clase: ClaseDeNotaParaLaRuta): string =>
  `${rutaDeLasNotas(comprobanteId)}/nueva?clase=${clase}`;

/** «Reemplazar el comprobante» (NOTAS-2c-2): la factura que se reemplaza (N3/N4) o la compra cuyo comprobante se cambia (N1/N2) sale de la consulta del servidor; nunca un texto libre. */
export const rutaDeReemplazar = (comprobanteId: string): string =>
  `${rutaDeLaFactura(comprobanteId)}/reemplazar`;
export const rutaDeCambiarElComprobante = (recepcionId: string): string =>
  `${RUTA_DE_COMPRAS}/${recepcionId}/cambiar-comprobante`;

/** «Cargar factura» sobre una compra ya recibida sin facturar. */
export const rutaDeCargarLaFacturaDeLaCompra = (recepcionId: string): string =>
  `${RUTA_DE_COMPRAS}/${recepcionId}/cargar-factura`;

/** La lista de facturas; con cursor, la página que sigue (lo único que la dirección aporta). */
export const direccionDeLaListaDeFacturas = (despues: string | null): string =>
  direccionConCursor(RUTA_DE_FACTURAS, despues);

export const rutaDeLaCompra = (recepcionId: string): string => `${RUTA_DE_COMPRAS}/${recepcionId}`;

/** El formulario de «Corregir» una línea de la compra (Compras PR 10): el número de línea es un entero que sale de la ficha. */
export const rutaDeCorregirLaLinea = (recepcionId: string, linea: number): string =>
  `${rutaDeLaCompra(recepcionId)}/corregir/${String(linea)}`;

/** «Declarar pago» de la factura de una compra (Compras PR 8). */
export const rutaDelPago = (recepcionId: string): string => `${rutaDeLaCompra(recepcionId)}/pago`;

export type FiltroAplicado = Readonly<{
  estado: "TODAS" | "SIN_FACTURAR";
  desde: string | null;
  hasta: string | null;
}>;

/** La lista con este filtro (solo lo que se aparta del valor por defecto) y, si sigue, la página. */
export function direccionDeLaLista(filtro: FiltroAplicado, despues: string | null): string {
  const pares: [string, string][] = [];
  if (filtro.estado !== "TODAS") pares.push(["estado", filtro.estado]);
  if (filtro.desde !== null) pares.push(["desde", filtro.desde]);
  if (filtro.hasta !== null) pares.push(["hasta", filtro.hasta]);
  if (despues !== null) pares.push(["despues", despues]);
  return pares.length === 0
    ? RUTA_DE_COMPRAS
    : `${RUTA_DE_COMPRAS}?${new URLSearchParams(pares).toString()}`;
}

/**
 * La dirección de la descarga con el período YA APLICADO en la lista (lo que el servidor tomó de la dirección, no lo que se tipeó sin aplicar). Sin las dos fechas no hay archivo: `null`
 * (no se supone un período). El servidor valida de nuevo y rechaza más de 12 meses.
 */
export function direccionDeExportar(filtro: FiltroAplicado): string | null {
  if (filtro.desde === null || filtro.hasta === null) return null;
  return `${RUTA_DE_EXPORTAR_COMPRAS}?${new URLSearchParams([
    ["desde", filtro.desde],
    ["hasta", filtro.hasta],
  ]).toString()}`;
}

/** «Devoluciones al proveedor» (Compras N4): la lista, «Devolver» y el detalle de una devolución. El id del detalle es un UUID que sale de la consulta del servidor, nunca de un texto libre. */
export const RUTA_DE_DEVOLUCIONES = `${RUTA_DE_COMPRAS}/devoluciones`;
export const RUTA_DE_DEVOLVER = `${RUTA_DE_DEVOLUCIONES}/nueva`;
export const rutaDeLaDevolucion = (devolucionId: string): string =>
  `${RUTA_DE_DEVOLUCIONES}/${devolucionId}`;

/** La lista de devoluciones; con cursor, la página que sigue (lo único que la dirección aporta: la sucursal la pone el servidor). */
export const direccionDeLaListaDeDevoluciones = (despues: string | null): string =>
  direccionConCursor(RUTA_DE_DEVOLUCIONES, despues);

/** «Pedir el pago de facturas a Administración» de un proveedor (su id sale de la ficha). */
export const rutaDePedirElPago = (proveedorId: string): string =>
  `${RUTA_DE_COMPRAS}/proveedores/${encodeURIComponent(proveedorId)}/pedir-pago`;

/** «Proveedores con saldo» (Compras CP-5b): lo que se le debe a cada proveedor, con el orden elegido en la dirección (`?orden=vencidas`; sin orden, por lo que se debe). */
export const RUTA_DE_PROVEEDORES_CON_SALDO = `${RUTA_DE_COMPRAS}/proveedores-con-saldo`;
export const direccionDeProveedoresConSaldo = (orden: "debemos" | "vencidas"): string =>
  orden === "debemos"
    ? RUTA_DE_PROVEEDORES_CON_SALDO
    : `${RUTA_DE_PROVEEDORES_CON_SALDO}?orden=${orden}`;

export const RUTA_DE_DIFERENCIAS = "/compras/diferencias";
/** La lista de diferencias en un estado y, si sigue, desde el cursor. */
export function direccionDeLasDiferencias(estado: string, despues?: string): string {
  const parametros = new URLSearchParams({ estado, ...(despues === undefined ? {} : { despues }) });
  return `${RUTA_DE_DIFERENCIAS}?${parametros.toString()}`;
}

export function rutaDeLaDiferencia(diferenciaId: string): string {
  return `${RUTA_DE_DIFERENCIAS}/${encodeURIComponent(diferenciaId)}`;
}

export const RUTA_DE_TOLERANCIAS = `${RUTA_DE_DIFERENCIAS}/tolerancias`;

/** La ficha de un proveedor (donde se declaran o se piden sus puntos de venta). */
export const rutaDelProveedor = (proveedorId: string): string =>
  `${RUTA_DE_COMPRAS}/proveedores/${encodeURIComponent(proveedorId)}`;

/** El mismo formulario de pedir el pago, para reemplazar un pedido frenado por un pago (DEC-COM-282). */
export const rutaParaActualizarElPedido = (proveedorId: string, pedidoId: string): string =>
  `${rutaDePedirElPago(proveedorId)}?actualiza=${encodeURIComponent(pedidoId)}`;
