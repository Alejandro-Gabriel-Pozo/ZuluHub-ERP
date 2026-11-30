import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * El modelo de vista del estado de la ficha de un producto (maqueta aprobada `productos.html`, botón «Desactivar» / «Reactivar» del pie de la solapa «Datos» y marca «Desactivado»): qué marca
 * lleva el producto y qué botón se ofrece. Puro: sin React ni servidor. Los textos son los ya aprobados del catálogo (`catalogo.accion.desactivar`, `catalogo.accion.reactivar` y
 * `catalogo.estado.desactivado`); no se arma ningún texto nuevo. El botón pide el estado CONTRARIO al de hoy. Sin permiso sale apagado, no desaparece: el servidor igual decide.
 */
export type EstadoDeProductoArmado = Readonly<{
  /** El estado que pide el botón (el contrario al de hoy). */
  activoPedido: boolean;
  /** La marca «Desactivado»; `null` si el producto está activo. */
  marca: string | null;
  boton: string;
  /** Si el botón se puede tocar. */
  puede: boolean;
}>;

export function armarElEstadoDelProducto(
  activo: boolean,
  puede: boolean,
  d: DiccionarioResuelto = {},
): EstadoDeProductoArmado {
  return {
    activoPedido: !activo,
    marca: activo ? null : texto(d, "catalogo.estado.desactivado"),
    boton: texto(d, activo ? "catalogo.accion.desactivar" : "catalogo.accion.reactivar"),
    puede,
  };
}
