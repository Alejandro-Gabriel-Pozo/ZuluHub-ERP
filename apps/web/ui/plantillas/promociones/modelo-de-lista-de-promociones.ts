import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { conAvisoDeGuardado } from "../../patrones/guardado";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { RUTA_DE_NUEVA_PROMOCION } from "./modelo-de-promocion";

/**
 * El modelo de vista de la lista de promociones (maqueta «Promociones: lista, guardado, errores y lugar a elegir», aprobada por el dueño el 15/12/2026, DEC-CAT-063): de lo que entrega el
 * servidor, lo que se ve en cada fila (nombre, precio, cuántos lugares, la marca «Desactivado» y el botón «Desactivar» / «Reactivar»), y NADA más. Puro: sin React ni servidor. Los textos salen del
 * catálogo; solo son nuevos «Lugares» y «Todavía no hay promociones.»; «Desactivar», «Reactivar» y «Desactivado» son los ya aprobados. El botón pide el estado CONTRARIO al de hoy y sale apagado
 * (no desaparece) si la persona no puede cambiarlo: es la ayuda; el guard decide.
 */

/** La dirección de la lista de promociones. */
export const RUTA_DE_PROMOCIONES = "/catalogo/promociones";

/** La pantalla de «Editar» de una promoción: el id es el de la dirección y lo vuelve a validar el servidor. */
export const rutaDeLaPromocion = (id: string): string =>
  `${RUTA_DE_PROMOCIONES}/${encodeURIComponent(id)}`;

/** El parámetro con la promoción recién guardada: su fila sale resaltada (solo si figura en la lista; cualquier otro valor se ignora). */
export const PARAMETRO_DE_PROMOCION_NUEVA = "nueva";

/** La lista con el aviso «Guardado» y la promoción que se acaba de guardar (el id es el que generó la pantalla: un identificador, nunca texto libre). */
export const rutaDeLaPromocionGuardada = (id: string): string =>
  `${conAvisoDeGuardado(RUTA_DE_PROMOCIONES)}&${PARAMETRO_DE_PROMOCION_NUEVA}=${encodeURIComponent(id)}`;

/** Una promoción como la entrega el servidor (`src/composicion/promociones-web.ts`, que la interfaz no importa). Misma forma, declarada acá por lo que la pantalla usa. */
export type PromocionParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  activa: boolean;
  /** Texto decimal exacto (nunca `number`); `null` si no tiene precio vigente. */
  precio: string | null;
  lugares: number;
}>;

export type FilaDePromocionArmada = Readonly<{
  id: string;
  nombre: string;
  /** «$ 18.500,00», o vacío si no tiene precio. */
  precio: string;
  lugares: string;
  /** La marca «Desactivado»; `null` si la promoción está activa. */
  marca: string | null;
  boton: string;
  /** «Editar» (lleva a la pantalla de la promoción); `null` si la persona no puede editar productos (la ayuda; el guard decide). */
  hrefDeEditar: string | null;
  /** El estado que pide el botón (el contrario al de hoy): lo liga la página a la acción. */
  activaPedida: boolean;
  /** Si el botón se puede tocar. */
  puede: boolean;
}>;

/** Las promociones, en el orden del servidor (por nombre), todas: las desactivadas también, con su marca. */
export function armarLaListaDePromociones(
  promociones: readonly PromocionParaLaPantalla[],
  puedeDesactivar: boolean,
  puedeReactivar: boolean,
  puedeEditar: boolean,
  d: DiccionarioResuelto = {},
): readonly FilaDePromocionArmada[] {
  return promociones.map((p) => ({
    id: p.id,
    nombre: p.nombre,
    precio: p.precio === null ? "" : formatearImporte(p.precio),
    lugares: String(p.lugares),
    hrefDeEditar: puedeEditar ? rutaDeLaPromocion(p.id) : null,
    marca: p.activa ? null : texto(d, "catalogo.estado.desactivado"),
    boton: texto(d, p.activa ? "catalogo.accion.desactivar" : "catalogo.accion.reactivar"),
    activaPedida: !p.activa,
    puede: p.activa ? puedeDesactivar : puedeReactivar,
  }));
}

/** «Nueva promoción» (arriba de la lista): `null` si la persona no puede crear ni cambiar precios (la ayuda; el guard decide). */
export function armarElEnlaceDeNuevaPromocion(
  puede: boolean,
  d: DiccionarioResuelto = {},
): Readonly<{ href: string; texto: string }> | null {
  return puede
    ? { href: RUTA_DE_NUEVA_PROMOCION, texto: texto(d, "catalogo.promocion.titulo") }
    : null;
}

/** Los textos fijos de la lista (todo texto plano: la página se los pasa a la pantalla). «Nombre» y «Precio» son los de «Nueva promoción»: un texto, una clave. */
export function textosDeLaListaDePromociones(d: DiccionarioResuelto = {}) {
  return {
    editar: texto(d, "catalogo.accion.editar"),
    nombre: texto(d, "catalogo.dato.nombre"),
    precio: texto(d, "catalogo.promocion.precio"),
    lugares: texto(d, "catalogo.promocion.lugares"),
    vacia: texto(d, "catalogo.promocion.vacia"),
  };
}
