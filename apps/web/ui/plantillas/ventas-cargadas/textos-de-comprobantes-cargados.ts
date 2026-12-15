import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { ALICUOTAS_DE_UN_CONCEPTO } from "./modelo-de-ventas-cargadas";

/**
 * Los textos de la lista y el detalle de los comprobantes cargados (CVC-3b-2) ya resueltos, como DATOS PLANOS (sin funciones: viajan a componentes de cliente). Acá no se arma ningún texto nuevo: los diez de la
 * maqueta v14 son los aceptados (DEC-CVC-038, claves `ventas_cargadas.*`); «Sucursal», «Fecha», «Cliente», «Total», «Estado», «Desde», «Hasta», «Todos», «Anulado», «Conceptos» y «Página siguiente» ya existen en el
 * catálogo. Los que llevan un valor («Reemplazada por la {número}», «Registrado por {persona} · {fecha}») los completa el modelo, con las plantillas del catálogo.
 */
export type TextosDeComprobantesCargados = Readonly<{
  sucursal: string;
  puntoDeVenta: string;
  desde: string;
  hasta: string;
  estado: string;
  todos: string;
  /** La opción vacía del selector de sucursal cuando todavía no hay una elegida. */
  elegir: string;
  cargado: string;
  anulado: string;
  conceptos: string;
  notasSobreLaFactura: string;
  historia: string;
  paginaSiguiente: string;
  /** El nombre de cada alícuota ofrecida («21 %»), por su valor. */
  alicuotas: Readonly<Record<string, string>>;
}>;

export function textosDeComprobantesCargados(): TextosDeComprobantesCargados {
  return {
    sucursal: texto({}, "sucursal.etiqueta"),
    puntoDeVenta: texto({}, "ventas_cargadas.filtro.punto_de_venta"),
    desde: texto({}, "fiscal.pantalla.listado_rotulo_desde"),
    hasta: texto({}, "fiscal.pantalla.listado_rotulo_hasta"),
    estado: texto({}, "fiscal.pantalla.listado_rotulo_estado"),
    todos: texto({}, "fiscal.pantalla.listado_todos"),
    elegir: texto({}, "selector.elegir_una_opcion"),
    cargado: texto({}, "ventas_cargadas.estado.cargado"),
    anulado: texto({}, "caja.estado.anulado"),
    conceptos: texto({}, "ventas_cargadas.conceptos.titulo"),
    notasSobreLaFactura: texto({}, "ventas_cargadas.detalle.notas_sobre_la_factura"),
    historia: texto({}, "ventas_cargadas.detalle.historia"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
    alicuotas: Object.fromEntries(
      ALICUOTAS_DE_UN_CONCEPTO.map(([valor, clave]) => [valor, texto({}, clave)]),
    ),
  };
}
