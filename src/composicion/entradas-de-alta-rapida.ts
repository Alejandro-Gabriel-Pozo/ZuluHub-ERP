import { z } from "zod";
import { esClaseDeUso, type ClaseDeUso } from "../modulos/catalogo/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, texto } from "./entradas-de-facturacion";

/**
 * La entrada del alta rápida de un producto (la «Nuevo producto» de la hoja de ingredientes y, por fila, la carga rápida; DEC-PRO-011): de lo que manda la pantalla a lo que aceptan
 * `crearProductoRapido` y `controlarArticulo`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: del pedido solo se leen las cuatro claves de este esquema (la empresa y la persona las pone el servidor) y la clase tiene que ser una de las que una cocina carga
 * (`CLASES_DE_LA_ALTA_RAPIDA`): lo que no se declara no pasa (un producto vendible o un insumo de packaging se dan de alta por la alta completa). La clave de creación es el `id` del producto
 * (idempotencia: el mismo `id` y el mismo contenido devuelven el producto ya creado, sin duplicar). Qué es un nombre, una unidad o una clase válidos lo decide el dominio dentro de la transacción.
 * Chequeo: `test/web/entradas-de-alta-rapida.test.ts`.
 */

/** Las clases que la alta rápida de la cocina ofrece, en el orden en que se muestran. Materia prima y reventa llevan control de stock; el elaborado aparece solo como ingrediente. */
export const CLASES_DE_LA_ALTA_RAPIDA = [
  "MATERIA_PRIMA",
  "ELABORADO",
  "REVENTA",
] as const satisfies readonly ClaseDeUso[];

const FORMA_DEL_PEDIDO = z.object({
  claveDeCreacion: identificador,
  claseDeUso: texto,
  unidadBaseId: texto,
  nombre: texto,
});

export type PedidoDeAltaRapida = Readonly<{
  claveDeCreacion: string;
  claseDeUso: (typeof CLASES_DE_LA_ALTA_RAPIDA)[number];
  unidadBaseId: string;
  nombre: string;
}>;

const esClaseDeLaAltaRapida = (valor: string): valor is PedidoDeAltaRapida["claseDeUso"] =>
  esClaseDeUso(valor) && (CLASES_DE_LA_ALTA_RAPIDA as readonly string[]).includes(valor);

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida o la clase no es de la alta rápida (sin decir cuál campo ni el valor recibido). */
export function leerElPedidoDeAltaRapida(
  crudo: unknown,
): Resultado<PedidoDeAltaRapida, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  if (!forma.ok || !esClaseDeLaAltaRapida(forma.valor.claseDeUso)) return err("PEDIDO_INVALIDO");
  return ok({ ...forma.valor, claseDeUso: forma.valor.claseDeUso });
}
