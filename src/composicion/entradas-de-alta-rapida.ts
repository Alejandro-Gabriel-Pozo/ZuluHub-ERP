import { z } from "zod";
import { CLASES_COMPRABLES, esClaseDeUso, type ClaseDeUso } from "../modulos/catalogo/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";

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

/**
 * El alta desde «Nueva compra» (DEC-COM-210): las mismas cuatro claves y, opcional, la alícuota; la clase es una de las que se compran (`CLASES_COMPRABLES`, la lista del catálogo).
 * Vacía es «sin alícuota», nunca 0 %. Que la alícuota sea una de las que admite un producto lo decide el dominio. Chequeo: `test/web/alta-de-producto-desde-la-compra.test.ts`.
 */
const FORMA_DESDE_LA_COMPRA = FORMA_DEL_PEDIDO.extend({ alicuota: texto.optional() });

export type PedidoDeAlta = Readonly<{
  claveDeCreacion: string;
  claseDeUso: ClaseDeUso;
  unidadBaseId: string;
  nombre: string;
  alicuota?: string | undefined;
}>;

export function leerElPedidoDeAltaDesdeLaCompra(
  crudo: unknown,
): Resultado<PedidoDeAlta, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DESDE_LA_COMPRA, crudo);
  if (!forma.ok) return err("PEDIDO_INVALIDO");
  const { alicuota, claseDeUso, ...resto } = forma.valor;
  const comprable = CLASES_COMPRABLES.find((clase) => clase === claseDeUso);
  if (comprable === undefined) return err("PEDIDO_INVALIDO");
  return ok({
    ...resto,
    claseDeUso: comprable,
    alicuota: alicuota === "" ? undefined : alicuota,
  });
}

/** Cuántas filas acepta un pedido de la carga rápida: un tope de seguridad, no una regla de negocio (una cocina carga unas decenas de insumos de una vez). */
export const MAXIMO_DE_FILAS_DE_LA_CARGA_RAPIDA = 100;

/**
 * Las filas de la carga rápida (DEC-PRO-013): una lista de 1 a `MAXIMO_DE_FILAS_DE_LA_CARGA_RAPIDA` pedidos de alta, cada uno todavía SIN validar (`leerElPedidoDeAltaRapida` lo valida fila por fila para que
 * una fila mala no tire a las demás). Lo que no es una lista, está vacía o pasa el tope sale como `"PEDIDO_INVALIDO"`.
 */
export function leerLasFilasDeAltaRapida(
  crudo: unknown,
): Resultado<readonly unknown[], "PEDIDO_INVALIDO"> {
  if (!Array.isArray(crudo)) return err("PEDIDO_INVALIDO");
  const filas: readonly unknown[] = crudo;
  if (filas.length === 0 || filas.length > MAXIMO_DE_FILAS_DE_LA_CARGA_RAPIDA) {
    return err("PEDIDO_INVALIDO");
  }
  return ok(filas);
}
