import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Órdenes de compra» ya resueltos (N4): la lista, el detalle, «Nueva orden», «Pedir» y «Anular». Cada texto sale del catálogo con su fuente (`catalogo-compras.ts` y la ficha `ficha-de-ordenes.ts`).
 * Lo que no tiene texto aprobado NO se escribe acá: va a la lista de textos por aprobar del PR.
 */
export type TextosDeOrdenes = Readonly<{
  titulo: string;
  nuevaOrden: string;
  orden: string;
  borrador: string;
  pedida: string;
  cerrada: string;
  anulada: string;
  sinRecibir: string;
  recibidaParcial: string;
  recibida: string;
  proveedor: string;
  sucursalDeDestino: string;
  entregaPrevista: string;
  pedido: string;
  recibido: string;
  precio: string;
  sinPrecio: string;
  cantidad: string;
  pedir: string;
  anular: string;
  motivo: string;
  cancelar: string;
  cerrar: string;
  recibir: string;
  guardar: string;
  agregarProducto: string;
  quitar: string;
  sinElegir: string;
  sinResultados: string;
  escribiParaVerMas: string;
  paginaSiguiente: string;
  enviando: string;
  reintentar: string;
}>;

export function textosDeOrdenes(): TextosDeOrdenes {
  return {
    titulo: texto({}, "compras.orden.ordenes_de_compra"),
    nuevaOrden: texto({}, "compras.orden.nueva_orden"),
    orden: texto({}, "compras.orden.orden"),
    borrador: texto({}, "compras.orden.borrador"),
    pedida: texto({}, "compras.compra.pedida"),
    cerrada: texto({}, "compras.orden.cerrada"),
    anulada: texto({}, "compras.orden.anulada"),
    sinRecibir: texto({}, "compras.orden.sin_recibir"),
    recibidaParcial: texto({}, "compras.compra.recibida_parcial"),
    recibida: texto({}, "compras.factura.recibida"),
    proveedor: texto({}, "compras.compra.proveedor"),
    sucursalDeDestino: texto({}, "compras.orden.sucursal_de_destino"),
    entregaPrevista: texto({}, "compras.orden.entrega_prevista"),
    pedido: texto({}, "compras.orden.pedido"),
    recibido: texto({}, "compras.orden.recibido"),
    precio: texto({}, "fiscal.pantalla.emitir_precio"),
    sinPrecio: texto({}, "catalogo.precio.sin_precio"),
    cantidad: texto({}, "compras.compra.cantidad"),
    pedir: texto({}, "compras.compra.pedir"),
    anular: texto({}, "ventas.ticket.anular"),
    motivo: texto({}, "ventas.ticket.motivo"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    recibir: texto({}, "compras.recepcion.recibir"),
    guardar: texto({}, "catalogo.accion.guardar"),
    agregarProducto: texto({}, "catalogo.seccion.agregar_producto"),
    quitar: texto({}, "catalogo.accion.quitar"),
    sinElegir: texto({}, "catalogo.dato.sin_elegir"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    escribiParaVerMas: texto({}, "compras.busqueda.escribi_para_ver_mas"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
    enviando: texto({}, "conexion.enviando"),
    reintentar: texto({}, "estado.reintentar"),
  };
}
