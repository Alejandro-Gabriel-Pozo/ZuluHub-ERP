import "server-only";
/**
 * Parte dedicada de `modulos.ts` (archivo central, ver su encabezado): Las ofertas de botones del módulo catálogo: crear, editar y cambiar el precio de productos.
 */
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { ofertaDe, permisosDeLaPersona, puedeLaAccion } from "./permisos-de-la-persona";

/**
 * ¿La persona puede guardar los datos de un producto? Es la oferta de `productos.editar` (gerente y administrador) que el servidor calcula con `ofertaDe`: con el módulo en solo
 * lectura o sin el rol, no. Si no se pudieron leer los permisos, `false` (cierra, no abre). Ocultar no es autorizar: guardar vuelve a pasar por el guard. Es solo la ayuda que apaga
 * «Guardar» (DEC-0346, aprobada por el dueño el 12/11/2026). Chequeo: `test/web/ficha-de-producto-acceso.test.ts`.
 */
export async function puedeEditarProductos(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && ofertaDe("productos.editar", permisos).permitida;
}

/**
 * ¿La persona puede crear un producto? Es la oferta de `productos.crear` (gerente y administrador) que el servidor calcula con `ofertaDe`: con el módulo en solo lectura o sin el rol, no.
 * Si no se pudieron leer los permisos, `false` (cierra, no abre). Ocultar no es autorizar: crear vuelve a pasar por el guard. Es solo la ayuda que apaga «Guardar» (DEC-0346, aprobada
 * por el dueño el 12/11/2026). Chequeo: `test/web/alta-de-producto-acceso.test.ts`.
 */
export async function puedeCrearProductos(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && ofertaDe("productos.crear", permisos).permitida;
}

/**
 * ¿La persona puede cambiar el precio de un producto? Es la oferta de `productos.cambiar_precio` (gerente y administrador) que el servidor calcula con `ofertaDe`: con el módulo en
 * solo lectura o sin el rol, no. Si no se pudieron leer los permisos, `false` (cierra, no abre). Ocultar no es autorizar: cambiar vuelve a pasar por el guard. Es solo la ayuda que apaga
 * «Guardar» (DEC-0346, aprobada por el dueño el 12/11/2026). Chequeo: `test/web/precios-de-producto-acceso.test.ts`.
 */
export async function puedeCambiarPrecios(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && ofertaDe("productos.cambiar_precio", permisos).permitida;
}

/**
 * ¿La persona puede poner el producto en el estado contrario al de hoy? Si hoy está activo, la oferta de `productos.desactivar`; si está desactivado, la de `productos.reactivar` (las dos,
 * gerente y administrador), que el servidor calcula con `ofertaDe`. Si no se pudieron leer los permisos, `false` (cierra, no abre). Ocultar no es autorizar: el caso de uso vuelve a pasar por el
 * guard. Es solo la ayuda que apaga el botón. Chequeo: `test/web/estado-de-producto-acceso.test.ts`.
 */
export async function puedeCambiarElEstadoDelProducto(
  contexto: ContextoOperativo,
  activoHoy: boolean,
): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return (
    permisos !== null &&
    ofertaDe(activoHoy ? "productos.desactivar" : "productos.reactivar", permisos).permitida
  );
}

export const puedeEditarOpciones = (contexto: ContextoOperativo): Promise<boolean> =>
  puedeLaAccion(contexto, "opciones.editar"); // oferta de `opciones.editar` (gerente y administrador): solo apaga botones, el guard decide (DEC-0346); `test/web/opciones-acceso.test.ts`

/**
 * ¿La persona puede cambiar el tilde «Se controla el stock»? Es la oferta de `articulos.controlar` (gerente y administrador) que el servidor calcula con `ofertaDe`; si no se pudieron leer los
 * permisos, `false` (cierra, no abre). Ocultar no es autorizar: fijar el control vuelve a pasar por el guard. Es solo la ayuda que apaga la casilla. Chequeo: `test/web/control-de-stock-acceso.test.ts`.
 */
export async function puedeControlarElStock(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && ofertaDe("articulos.controlar", permisos).permitida;
}

/** ¿El plan tiene la perilla `produccion`? Solo decide si la ficha ofrece «Se produce en tanda»; encender vuelve a exigirla en el servidor. Sin permisos legibles, `false`. */
export async function produccionEncendida(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.funcionesEncendidas.includes("produccion");
}

/**
 * ¿El plan tiene la perilla `venta_por_fracciones_y_peso`? Solo decide si la ficha ofrece «Cómo se vende»; poner fracciones vuelve a exigirla en el servidor (`cambiarFormaDeVenta`). Es solo la ayuda
 * que no muestra lo que el plan no incluye (todo nace cerrado). Sin permisos legibles, `false` (cierra, no abre).
 */
export async function fraccionesEncendidas(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.funcionesEncendidas.includes("venta_por_fracciones_y_peso");
}
