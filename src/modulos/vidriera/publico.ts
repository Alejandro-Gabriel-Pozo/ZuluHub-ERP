/**
 * Entrada pública del módulo de carta (cómo se presenta el catálogo al público: la carta pública por sucursal, sus secciones y el orden de sus renglones, y el
 * botón «Ocultar»). Separado de `catalogo` por decisión del dueño (registro de decisiones, familia CAT): hoy sigue operando sobre las MISMAS tablas del catálogo, por
 * el contrato público de ese módulo (`catalogo/publico.ts`) — esta separación es de código (casos de uso propios, con su propio permiso y su propia auditoría, ya
 * declarados), no de esquema. Los demás módulos (pantallas, composición) solo importan de acá lo que es de la carta.
 */
export { DECLARACIONES as DECLARACIONES_DE_CARTA } from "./casos-de-uso/declaraciones";
export { crearCasosDeUsoDeCarta, type CasosDeUsoDeCarta } from "./casos-de-uso/casos-de-uso";

export type {
  AlcanceDeOcultamiento,
  EntradaDeOcultarProducto,
  SalidaDeOcultarProducto,
} from "./casos-de-uso/ocultar-producto";
export type {
  EntradaDeGuardarCartaPublica,
  SalidaDeGuardarCartaPublica,
} from "./casos-de-uso/guardar-carta-publica";
export type {
  EntradaDeCrearSeccion,
  EntradaDeEditarSeccion,
  SalidaDeCrearSeccion,
  SalidaDeEditarSeccion,
} from "./casos-de-uso/secciones";
export type {
  EntradaDeReordenarSecciones,
  SalidaDeReordenarSecciones,
} from "./casos-de-uso/reordenar-secciones";
export type {
  EntradaDeDestacarRenglon,
  EntradaDeOrdenarRenglones,
  SalidaDeDestacarRenglon,
  SalidaDeOrdenarRenglones,
} from "./casos-de-uso/orden-de-carta";
export { editarSeccionDeCartaDeProductoEnTx } from "./casos-de-uso/seccion-de-carta-de-producto";
export type {
  EntradaDeEditarSeccionDeCartaDeProducto,
  SalidaDeEditarSeccionDeCartaDeProducto,
} from "./casos-de-uso/seccion-de-carta-de-producto";
export { editarFotoDeProductoEnTx } from "./casos-de-uso/foto-de-producto";
export type {
  EntradaDeEditarFotoDeProducto,
  SalidaDeEditarFotoDeProducto,
} from "./casos-de-uso/foto-de-producto";
