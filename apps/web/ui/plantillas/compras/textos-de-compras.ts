import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { CLAVE_DE_TEXTO_DEL_MEDIO, esUnMedioDePago } from "./pago/modelo-de-pago";

/**
 * Los textos de «Compras» y «Compra» ya resueltos (Compras PR 3). Acá no se arma ningún texto nuevo: se eligen los aprobados del catálogo (cada uno con su fuente en `catalogo-compras.ts` y,
 * los de otros módulos con el mismo texto, en su catálogo). Lo que la maqueta dice y no tiene texto aprobado NO se escribe: va a «Pendiente de texto» del informe del PR.
 */
export type TextosDeCompras = Readonly<{
  titulo: string;
  compra: string;
  todas: string;
  sinFacturar: string;
  recibidaSinFacturar: string;
  anulada: string;
  sinPrecio: string;
  desde: string;
  hasta: string;
  estado: string;
  aplicarFiltros: string;
  paginaSiguiente: string;
  sinResultados: string;
  verTodas: string;
  volver: string;
  motivo: string;
  remitoDelProveedor: string;
  sinRemito: string;
  entraATuStock: string;
  costoPorUnidadDeStock: string;
  total: string;
  vence: string;
  totalEnDolares: string;
  cotizacion: string;
  noPermitido: string;
  corregir: string;
  antes: string;
  anular: string;
  cancelar: string;
  cerrar: string;
  precio: string;
  precioPor: string;
  /** «Corregido por ana@ejemplo.com · 24/11/2026 21:14». */
  corregidoPor: (persona: string, cuando: string) => string;
  nuevaCompra: string;
  exportar: string;
  declararPago: string;
  facturaConDiferencias: string;
  notasDeCredito: string;
  cambiarElComprobante: string;
  cargarFactura: string;
  saldadaPorNotas: string;
  agregarMedio: string;
  quitar: string;
  fecha: string;
  medio: string;
  caja: string;
  importe: string;
  sinElegir: string;
  devolverElegirCaja: string;
  devolverSinCajas: string;
  devolverOtraCaja: string;
  cajaDondeEntra: string;
  anulado: string;
  /** «Efectivo», «Transferencia», …: el texto de cada medio de pago por su valor. */
  medioDePago: (medio: string) => string;
}>;

export function textosDeCompras(): TextosDeCompras {
  return {
    titulo: texto({}, "compras.compra.compras"),
    compra: texto({}, "compras.compra.compra"),
    todas: texto({}, "fiscal.pantalla.listado_todas"),
    sinFacturar: texto({}, "compras.compra.sin_facturar"),
    recibidaSinFacturar: texto({}, "compras.compra.recibida_sin_facturar"),
    anulada: texto({}, "compras.orden.anulada"),
    sinPrecio: texto({}, "catalogo.precio.sin_precio"),
    desde: texto({}, "fiscal.pantalla.listado_rotulo_desde"),
    hasta: texto({}, "fiscal.pantalla.listado_rotulo_hasta"),
    estado: texto({}, "fiscal.pantalla.listado_rotulo_estado"),
    aplicarFiltros: texto({}, "fiscal.pantalla.listado_aplicar"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    verTodas: texto({}, "compras.ficha.ver_todas"),
    volver: texto({}, "ventas.ticket.volver"),
    motivo: texto({}, "ventas.ticket.motivo"),
    remitoDelProveedor: texto({}, "compras.recepcion.remito_del_proveedor"),
    sinRemito: texto({}, "compras.recepcion.sin_remito"),
    entraATuStock: texto({}, "compras.compra.entra_a_tu_stock"),
    costoPorUnidadDeStock: texto({}, "compras.compra.costo_por_unidad_de_stock"),
    total: texto({}, "fiscal.pantalla.rotulo_total"),
    vence: texto({}, "compras.control.vence"),
    totalEnDolares: texto({}, "compras.factura.total_en_dolares"),
    cotizacion: texto({}, "compras.factura.cotizacion"),
    noPermitido: texto({}, "compras.error.sin_permiso"),
    corregir: texto({}, "compras.correccion.corregir"),
    antes: texto({}, "compras.correccion.antes"),
    anular: texto({}, "ventas.ticket.anular"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    precio: texto({}, "fiscal.pantalla.emitir_precio"),
    precioPor: texto({}, "compras.compra.precio_por"),
    corregidoPor: (persona, cuando) => texto({}, "cierre.corregido_por", { persona, cuando }),
    nuevaCompra: texto({}, "compras.compra.nueva_compra"),
    exportar: texto({}, "compras.exportacion.exportar"),
    declararPago: texto({}, "compras.pago.declarar"),
    facturaConDiferencias: texto({}, "compras.diferencia.sin_resolver_al_pagar"),
    notasDeCredito: texto({}, "compras.factura.notas_de_credito"),
    cambiarElComprobante: texto({}, "compras.reemplazo.cambiar_comprobante"),
    cargarFactura: texto({}, "compras.factura.cargar_factura"),
    saldadaPorNotas: texto({}, "compras.notas.saldada_por_notas"),
    agregarMedio: texto({}, "caja.medios.agregar"),
    quitar: texto({}, "catalogo.accion.quitar"),
    fecha: texto({}, "fiscal.pantalla.rotulo_fecha"),
    medio: texto({}, "ventas.cobro.medio"),
    caja: texto({}, "caja.pantalla.titulo"),
    importe: texto({}, "ventas.cobro.importe"),
    sinElegir: texto({}, "catalogo.dato.sin_elegir"),
    devolverElegirCaja: texto({}, "compras.pagos.devolver_elegir_caja"),
    devolverSinCajas: texto({}, "compras.pagos.devolver_sin_cajas"),
    devolverOtraCaja: texto({}, "compras.pagos.devolver_otra_caja"),
    cajaDondeEntra: texto({}, "compras.pagos.caja_donde_entra"),
    anulado: texto({}, "caja.estado.anulado"),
    // Un medio que la pantalla no conoce se dice con su propio valor (nunca se esconde).
    medioDePago: (medio) =>
      esUnMedioDePago(medio) ? texto({}, CLAVE_DE_TEXTO_DEL_MEDIO[medio]) : medio,
  };
}
