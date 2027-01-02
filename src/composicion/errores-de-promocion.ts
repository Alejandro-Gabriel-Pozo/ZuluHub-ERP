import type { EntradaDeCrearConjunto } from "../modulos/catalogo/publico";

/**
 * Qué plato o lugar de una promoción falla (E8-T10, PR-B; DEC-CAT-064): de un rechazo del contenido (`ErrorDeContenido` y `ErrorDeLugar` del dominio) al código público con SOLO posiciones (la
 * del lugar y, si lo hay, la del plato dentro de ese lugar, las dos desde 1, como se ordenan en el pedido). Los nombres no viajan: la pantalla los pone con lo que ya conoce (`armado-de-la-promocion.ts`).
 * Pura: sin base ni servidor. Lo que no es de un lugar del pedido (sin componentes, demasiados lugares, una posición que no existe) no se traduce: sale el genérico. Un plato que no está en el pedido
 * (no debería pasar) baja a «el lugar no está completo», nunca a un plato inventado.
 * Previene: el mensaje genérico para cualquier rechazo de contenido, y un nombre o una posición que no es la del pedido. Chequeo: `errores-de-promocion.test.ts`.
 */

const DEL_PLATO: ReadonlySet<string> = new Set([
  "PLATO_REPETIDO",
  "DEMASIADAS_OPCIONES",
  "OPCION_REPETIDA",
  "MEDIDAS_INVALIDAS",
  "CANDIDATO_INVALIDO",
  "OPCION_PREDEFINIDA_INVALIDA",
]);
const DEL_LUGAR: ReadonlySet<string> = new Set([
  "CANTIDAD_INVALIDA",
  "DEMASIADOS_PLATOS",
  "LISTA_CON_POCOS_PLATOS",
  "COMPONENTE_INVALIDO",
]);

export type ErrorPublicoDePromocion = Readonly<{
  codigo:
    | "CATALOGO_PROMOCION_PLATO_INVALIDO"
    | "CATALOGO_PROMOCION_LUGAR_INVALIDO"
    | "CATALOGO_PROMOCION_CON_SERVICIO"
    | "CATALOGO_PROMOCION_SOLO_SERVICIOS";
  parametros: Readonly<Record<string, string>>;
}>;

const esObjeto = (x: unknown): x is Readonly<Record<string, unknown>> =>
  typeof x === "object" && x !== null;

/** El código público con las posiciones, o `null` si el error no es de un lugar de este pedido (el llamador sigue su camino común). */
export function errorDeContenidoDePromocion(
  error: unknown,
  componentes: EntradaDeCrearConjunto["componentes"],
): ErrorPublicoDePromocion | null {
  if (!esObjeto(error) || typeof error["codigo"] !== "string") return null;
  const { codigo, posicion } = error;
  if (!DEL_PLATO.has(codigo) && !DEL_LUGAR.has(codigo)) return null;
  if (typeof posicion !== "number" || !Number.isInteger(posicion)) return null;
  if (posicion < 1 || posicion > componentes.length) return null;
  const lugar = String(posicion);
  // Un servicio no entra en una promoción: se dice el motivo, no «el lugar no está completo».
  if (error["causa"] === "SOLO_SERVICIOS") {
    return { codigo: "CATALOGO_PROMOCION_SOLO_SERVICIOS", parametros: { lugar } };
  }
  if (error["causa"] === "ES_SERVICIO") {
    return { codigo: "CATALOGO_PROMOCION_CON_SERVICIO", parametros: { lugar } };
  }
  const componente = componentes[posicion - 1];
  const productoId = error["productoId"];
  if (DEL_PLATO.has(codigo) && componente !== undefined && typeof productoId === "string") {
    const indice =
      componente.tipo === "FIJO"
        ? -1
        : (componente.platos ?? []).findIndex((p) => p.productoId === productoId);
    if (indice >= 0) {
      return {
        codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO",
        parametros: { lugar, plato: String(indice + 1) },
      };
    }
  }
  return { codigo: "CATALOGO_PROMOCION_LUGAR_INVALIDO", parametros: { lugar } };
}
