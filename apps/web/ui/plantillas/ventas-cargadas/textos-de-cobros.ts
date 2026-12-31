import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos del selector de cobros (CVC-3) ya resueltos, como DATOS PLANOS (viajan a componentes de cliente). Los de la maqueta v14 (DEC-CVC-012 y 015), los aceptados por delegación (DEC-CVC-065) y los que ya
 * existían («Todos», «Desde», «Hasta», «Cerrar», «Medio de pago», «Pendiente de cobro», «Motivo», «Quitar», «Página siguiente»).
 */
export type TextosDeCobros = Readonly<{
  titulo: string;
  elegir: string;
  paraVincular: string;
  vincular: string;
  tipo: string;
  todos: string;
  ingresoDeDinero: string;
  ticket: string;
  /** Con el marcador `{numero}`. */
  ticketNumero: string;
  /** Con el marcador `{numero}`. */
  yaEstaEn: string;
  buscar: string;
  desde: string;
  hasta: string;
  paginaSiguiente: string;
  cerrar: string;
  sinCobros: string;
  quedaSinCobro: string;
  sinCobroVinculado: string;
  medioDePago: string;
  medioDerivado: string;
  diferenciaContraLaCaja: string;
  vinculados: string;
  seleccionado: string;
  totalDeLaFactura: string;
  diferencia: string;
  desvincular: string;
  motivo: string;
  suma: string;
  vacio: string;
  unicoCobro: string;
  unicoCobroSinCorregir: string;
  quitar: string;
}>;

export function textosDeCobros(): TextosDeCobros {
  return {
    titulo: texto({}, "ventas_cargadas.cobros.titulo"),
    elegir: texto({}, "ventas_cargadas.cobros.elegir"),
    paraVincular: texto({}, "ventas_cargadas.cobros.para_vincular"),
    vincular: texto({}, "ventas_cargadas.cobros.vincular"),
    tipo: texto({}, "ventas_cargadas.cobros.tipo"),
    todos: texto({}, "fiscal.pantalla.listado_todos"),
    ingresoDeDinero: texto({}, "ventas_cargadas.cobros.ingreso_de_dinero"),
    ticket: texto({}, "ventas_cargadas.cobros.ticket"),
    ticketNumero: texto({}, "ventas_cargadas.cobros.ticket_numero"),
    yaEstaEn: texto({}, "ventas_cargadas.cobros.ya_esta_en"),
    buscar: texto({}, "ventas_cargadas.cobros.buscar"),
    desde: texto({}, "fiscal.pantalla.listado_rotulo_desde"),
    hasta: texto({}, "fiscal.pantalla.listado_rotulo_hasta"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    sinCobros: texto({}, "ventas_cargadas.cobros.sin_cobros"),
    quedaSinCobro: texto({}, "ventas_cargadas.cobros.queda_sin_cobro"),
    sinCobroVinculado: texto({}, "ventas_cargadas.lista.sin_cobro_vinculado"),
    medioDePago: texto({}, "ventas_cargadas.detalle.medio_de_pago"),
    medioDerivado: texto({}, "ventas_cargadas.cobros.medio_derivado"),
    diferenciaContraLaCaja: texto({}, "ventas_cargadas.cobros.diferencia_contra_la_caja"),
    vinculados: texto({}, "ventas_cargadas.cobros.vinculados"),
    seleccionado: texto({}, "ventas_cargadas.cobros.seleccionado"),
    totalDeLaFactura: texto({}, "ventas_cargadas.cobros.total_de_la_factura"),
    diferencia: texto({}, "ventas_cargadas.cobros.diferencia"),
    desvincular: texto({}, "ventas_cargadas.cobros.desvincular"),
    motivo: texto({}, "ventas_cargadas.anular.motivo"),
    suma: texto({}, "ventas_cargadas.cobros.suma"),
    vacio: texto({}, "ventas_cargadas.cobros.vacio"),
    unicoCobro: texto({}, "ventas_cargadas.error.unico_cobro"),
    unicoCobroSinCorregir: texto({}, "ventas_cargadas.cobros.unico_sin_corregir"),
    quitar: texto({}, "catalogo.accion.quitar"),
  };
}
