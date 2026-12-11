import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * El modelo de vista de «Cambiar clase» en la ficha de un producto: si se ofrece el botón y a qué clase pasa. Puro: sin React ni servidor. El único texto es el ya aceptado `catalogo.accion.cambiar_clase`
 * (DEC-CAT-040); la clase de destino la decide el servidor de la ficha (`claseAlCambiar`, una sola regla) y acá no se arma ninguna regla. Sin permiso el botón sale apagado, no desaparece: el
 * servidor igual decide. Una clase que no se cambia (`null`) no dibuja nada.
 */
export type ClaseDeProductoArmada = Readonly<{
  /** La clase que pide el botón (la otra de la pareja). */
  claseNueva: "VENDIBLE" | "REVENTA";
  boton: string;
  /** Si el botón se puede tocar. */
  puede: boolean;
}>;

export function armarLaClaseDelProducto(
  claseAlCambiar: "VENDIBLE" | "REVENTA" | null,
  puede: boolean,
  d: DiccionarioResuelto = {},
): ClaseDeProductoArmada | null {
  if (claseAlCambiar === null) return null;
  return { claseNueva: claseAlCambiar, boton: texto(d, "catalogo.accion.cambiar_clase"), puede };
}
