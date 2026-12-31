import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Gastos» ya resueltos (Compras GS-2): la lista, la ficha y «Nuevo gasto». Los de la factura (comprobante, tipo, fechas, IVA, percepciones, totales, CUIT) salen de `textosDeNuevaCompra()`: una regla, un
 * lugar. Acá solo los propios del gasto (inventario de textos §6 del diseño, DEC-COM-028; «Agregar rubro» y el motivo de la suma de porcentajes esperan el OK del orquestador, DEC-COM-029) y los ya aprobados que
 * se reutilizan de otras pantallas (`caja.campo.sucursal`, `caja.estado.anulado`, `catalogo.accion.guardar`). Lo que no tiene texto aprobado NO se escribe acá.
 */
export type TextosDeGastos = Readonly<{
  titulo: string;
  nuevo: string;
  rubro: string;
  porcentaje: string;
  repartirPor: string;
  importe: string;
  netoARepartir: string;
  sinSucursal: string;
  periodo: string;
  periodoDelGasto: string;
  avisoPeriodoDelGasto: string;
  aPagar: string;
  avisoRepetido: string;
  avisoSalidaDeCaja: string;
  marcarConFactura: string;
  agregarRubro: string;
  ajustarImputacion: string;
  motivoDelAjuste: string;
  ajusteNoCambiaDeuda: string;
  historialDeImputacion: string;
  anular: string;
  motivo: string;
  cancelar: string;
  cerrar: string;
  sucursal: string;
  anulado: string;
  guardar: string;
  enviando: string;
  reintentar: string;
  sinResultados: string;
  paginaSiguiente: string;
}>;

export function textosDeGastos(): TextosDeGastos {
  return {
    titulo: texto({}, "compras.gasto.titulo_lista"),
    nuevo: texto({}, "compras.gasto.nuevo"),
    rubro: texto({}, "compras.gasto.rubro"),
    porcentaje: texto({}, "compras.gasto.porcentaje"),
    repartirPor: texto({}, "compras.gasto.repartir_por"),
    importe: texto({}, "ventas.cobro.importe"),
    netoARepartir: texto({}, "compras.gasto.neto_a_repartir"),
    sinSucursal: texto({}, "compras.gasto.sin_sucursal"),
    periodo: texto({}, "compras.gasto.periodo"),
    periodoDelGasto: texto({}, "compras.gasto.periodo_del_gasto"),
    avisoPeriodoDelGasto: texto({}, "compras.gasto.aviso_periodo_del_gasto"),
    aPagar: texto({}, "compras.gasto.a_pagar"),
    avisoRepetido: texto({}, "compras.gasto.aviso_repetido"),
    avisoSalidaDeCaja: texto({}, "compras.gasto.aviso_salida_de_caja"),
    marcarConFactura: texto({}, "compras.salida.marcar_con_factura"),
    agregarRubro: texto({}, "compras.gasto.agregar_rubro"),
    ajustarImputacion: texto({}, "compras.gasto.ajustar_imputacion"),
    motivoDelAjuste: texto({}, "compras.gasto.motivo_del_ajuste"),
    ajusteNoCambiaDeuda: texto({}, "compras.gasto.ajuste_no_cambia_deuda"),
    historialDeImputacion: texto({}, "compras.gasto.historial_de_imputacion"),
    anular: texto({}, "ventas.ticket.anular"),
    motivo: texto({}, "ventas.ticket.motivo"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    sucursal: texto({}, "caja.campo.sucursal"),
    anulado: texto({}, "caja.estado.anulado"),
    guardar: texto({}, "catalogo.accion.guardar"),
    enviando: texto({}, "conexion.enviando"),
    reintentar: texto({}, "estado.reintentar"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
  };
}
