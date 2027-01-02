import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Nueva promoción» (E8-T10; maqueta «Armar promoción por secciones», aprobada por el dueño el 15/12/2026, DEC-CAT-061). Los que ya tenían clave se reusan (un texto, una clave):
 * «Nombre», «Sin elegir», «Según medida», «Medida», «Restar uno» y «Sumar uno». Todo es TEXTO plano: la página (servidor) se lo pasa a la pantalla (cliente) y una función no cruza esa frontera.
 */
export type TextosDePromocion = ReturnType<typeof textosDePromocion>;

export function textosDePromocion(d: DiccionarioResuelto = {}) {
  return {
    titulo: texto(d, "catalogo.promocion.titulo"),
    nombre: texto(d, "catalogo.dato.nombre"),
    precio: texto(d, "catalogo.promocion.precio"),
    queLleva: texto(d, "catalogo.promocion.que_lleva"),
    asiQueda: texto(d, "catalogo.promocion.asi_queda"),
    guardarVersion: texto(d, "catalogo.promocion.guardar_version"),
    cantidad: texto(d, "catalogo.promocion.cantidad"),
    restarUno: texto(d, "ventas.venta.restar_uno"),
    sumarUno: texto(d, "ventas.venta.sumar_uno"),
    medida: texto(d, "ventas.venta.medida"),
    segunMedida: texto(d, "catalogo.precio.segun_medida"),
    sinElegir: texto(d, "catalogo.dato.sin_elegir"),
    todaLaSeccion: texto(d, "catalogo.promocion.toda_la_seccion"),
    sinLosServicios: texto(d, "catalogo.promocion.seccion_con_servicios"),
    eligeUno: texto(d, "catalogo.promocion.elige_uno"),
    vanTodos: texto(d, "catalogo.promocion.van_todos"),
    /** «{n} de {m}»: la plantilla, que la pantalla llena (`llenarMarcadores`) con los platos marcados y los que tiene la sección. */
    nDeM: texto(d, "catalogo.promocion.n_de_m"),
    /** T10b (DEC-CAT-063): el lugar «a elegir» con platos de varias secciones y su botón; «Quitar» es el ya aprobado del catálogo. */
    lugarAElegir: texto(d, "catalogo.promocion.lugar_a_elegir"),
    agregarLugarAElegir: texto(d, "catalogo.promocion.agregar_lugar_a_elegir"),
    quitar: texto(d, "catalogo.accion.quitar"),
    /** «Elige el cliente: {medidas}»: la plantilla, que la pantalla llena con los nombres de las medidas. */
    eligeElCliente: texto(d, "catalogo.promocion.elige_el_cliente"),
  };
}
