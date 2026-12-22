import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import {
  darDeAltaElProducto,
  type DependenciasDeAltaRapidaWeb,
} from "./alta-rapida-de-producto-web";
import {
  aProductoDeLaPantalla,
  type DependenciasDeComprarWeb,
  type ProductoParaComprarEnLaPantalla,
} from "./comprar-web";
import { leerElPedidoDeAltaDesdeLaCompra } from "./entradas-de-alta-rapida";

/**
 * «Nuevo producto» desde «Nueva compra» (DEC-COM-210): el MISMO alta del catálogo que la alta rápida (`darDeAltaElProducto`: `productos.crear`, alcance total, nombre único por empresa y
 * control de stock) y después lee el producto guardado, para que el renglón salga de lo que quedó en la base y no de lo que se escribió. Repetir con la misma clave no duplica: devuelve el mismo.
 * Chequeo: `test/integracion/alta-de-producto-desde-la-compra.test.ts`.
 */

export type DependenciasDeAltaDesdeLaCompraWeb = DependenciasDeAltaRapidaWeb &
  Pick<DependenciasDeComprarWeb, "consultas">;

export type ProductoCreadoDesdeLaCompra = Readonly<{
  producto: ProductoParaComprarEnLaPantalla;
  /** La clase lleva stock y no se pudo dejar controlada (permiso o módulo): la pantalla lo dice. */
  sinControlar: boolean;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

export async function darDeAltaDesdeLaCompra(
  d: DependenciasDeAltaDesdeLaCompraWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ProductoCreadoDesdeLaCompra>> {
  const pedido = leerElPedidoDeAltaDesdeLaCompra(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const alta = await darDeAltaElProducto(d, contexto, pedido.valor);
  if (!alta.ok) return alta;
  try {
    const leido = await d
      .consultas()
      .productosParaComprar(contexto, { productoId: alta.dato.productoId });
    const producto = leido.ok ? leido.valor.productos[0] : undefined;
    if (producto === undefined) return { ok: false, error: GENERICO };
    return {
      ok: true,
      dato: { producto: aProductoDeLaPantalla(producto), sinControlar: alta.dato.sinControlar },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
