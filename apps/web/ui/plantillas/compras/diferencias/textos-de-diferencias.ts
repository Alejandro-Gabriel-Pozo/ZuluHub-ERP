import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Diferencias de compra» (lista y hoja «Resolver»). */
export function textosDeDiferencias() {
  return {
    titulo: texto({}, "roles.accion.diferencias_de_compra.ver"),
    resolver: texto({}, "roles.accion.diferencias_de_compra.resolver"),
    motivo: texto({}, "ventas.ticket.motivo"),
    tolerancias: texto({}, "roles.accion.compras.configurar_tolerancias"),
    vincular: texto({}, "compras.diferencia.vincular_documento"),
    cambiar: texto({}, "compras.diferencia.cambiar_lo_pedido"),
    cubierto: texto({}, "compras.diferencia.cubierto"),
    falta: texto({}, "compras.diferencia.falta"),
    cantidad: texto({}, "compras.compra.cantidad"),
    sinElegir: texto({}, "catalogo.dato.sin_elegir"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrarHoja: texto({}, "vidriera.producto.cerrar"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
    facturado: texto({}, "compras.conciliacion.facturado"),
    recibido: texto({}, "compras.conciliacion.recibido"),
    pedido: texto({}, "compras.orden.pedido"),
    estados: {
      ABIERTA: texto({}, "caja.estado.abierta"),
      ESPERANDO_DOCUMENTO: texto({}, "compras.diferencia.esperando_documento"),
      RESUELTA: texto({}, "compras.diferencia.resuelta"),
      ANULADA: texto({}, "compras.orden.anulada"),
    },
    tipos: {
      FACTURADO_DISTINTO_DE_LO_RECIBIDO: texto({}, "compras.diferencia.cantidad_distinta"),
      PRECIO_DISTINTO: texto({}, "compras.diferencia.precio_distinto"),
    },
    resoluciones: {
      ACEPTADA: texto({}, "compras.diferencia.se_acepta"),
      NOTA_DE_CREDITO: texto({}, "compras.diferencia.nota_de_credito"),
      NOTA_DE_DEBITO: texto({}, "compras.diferencia.nota_de_debito"),
      DEVOLUCION: texto({}, "compras.diferencia.devolucion"),
      FACTURA_COMPLEMENTARIA: texto({}, "compras.diferencia.factura_complementaria"),
      CORREGIDA_POR_EL_PROVEEDOR: texto({}, "compras.diferencia.la_corrige_el_proveedor"),
    },
  };
}

export type TextosDeDiferencias = ReturnType<typeof textosDeDiferencias>;
