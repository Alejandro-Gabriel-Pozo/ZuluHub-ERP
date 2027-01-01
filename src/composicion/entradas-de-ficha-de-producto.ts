import { z } from "zod";
import {
  leerDireccionPegada,
  type PartesDeDireccion,
} from "../capacidades/activos/direccion-externa";
import {
  admiteAlicuotaLaClase,
  vendeLaClase,
  type EntradaDeEditarProducto,
  type Producto,
} from "../modulos/catalogo/publico";
import type { EntradaDeEditarFotoDeProducto } from "../modulos/vidriera/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";

/**
 * La entrada de la ficha de datos de un producto (A1, T2a): de lo que manda el formulario a lo que acepta `editarProducto`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: del pedido solo se leen las claves que declara este esquema (`z.object` descarta el resto: no se puede mandar la clase, la unidad, la empresa ni el
 * estado), y la empresa y la persona las pone el servidor. Esta capa dice si el dato tiene la FORMA pedida; qué es un nombre, un código o una alícuota válidos lo decide el
 * dominio dentro de la transacción (largos y conjuntos viven una vez, en sus primitivas).
 *
 * Dos reglas que previenen perder datos en silencio, porque `editarProducto` reemplaza la ficha ENTERA (lo que no se manda queda vacío):
 *  - **Lo que el pedido no trae conserva lo guardado.** Un campo ausente (la pantalla no lo ofreció: una alícuota o una sección que no están entre las opciones, o la
 *    descripción, que esta pantalla no edita) toma el valor que el producto ya tiene; uno que llega vacío lo borra a propósito.
 *  - **Lo que la clase no admite va vacío.** Una clase que no se vende (materia prima, insumo, elaborado) no lleva nombre de cocina, descripción ni sección (la alícuota sí va en materia prima e insumo): aunque
 *    el pedido los traiga, no se mandan.
 * Chequeo: `entradas-de-ficha-de-producto.test.ts`.
 */

const opcional = z.string().max(1000).optional();

const FORMA_DEL_PEDIDO = z.object({
  productoId: identificador,
  versionEsperada: entero,
  nombre: texto,
  nombreDeCocina: opcional,
  codigo: opcional,
  codigoDeBarras: opcional,
  alicuota: opcional,
  seccionDeCartaId: opcional,
});

/** Lo que pide la pantalla al guardar; un campo `undefined` es «no vino» (conserva lo guardado) y `""` es «vacío» (lo borra). */
export type PedidoDeLaFicha = z.output<typeof FORMA_DEL_PEDIDO>;

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida (sin decir cuál campo ni el valor recibido). */
export function leerElPedidoDeLaFicha(
  crudo: unknown,
): Resultado<PedidoDeLaFicha, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  if (!forma.ok) return err("PEDIDO_INVALIDO");
  return ok(forma.valor);
}

/** Lo que de un producto hace falta para armar el pedido al caso de uso. */
export type ProductoParaEditar = Pick<
  Producto,
  | "id"
  | "claseDeUso"
  | "nombreDeCocina"
  | "descripcionEnCarta"
  | "codigo"
  | "codigoDeBarras"
  | "alicuota"
  | "seccionDeCartaId"
>;

/**
 * El pedido a `editarProducto`: ver arriba las dos reglas. El nombre siempre viene del pedido (es el dato obligatorio de la pantalla). La sección de la carta NO
 * va acá (separación de la carta, decisión del dueño): la edita su propio caso de uso, `editarSeccionDeCartaDeProducto`, en una segunda escritura
 * (`entradaDeEditarSeccionDeCartaDeProducto`, debajo), con la versión que devuelve esta primera.
 */
export function entradaDeEditarProducto(
  pedido: PedidoDeLaFicha,
  actual: ProductoParaEditar,
): EntradaDeEditarProducto {
  const vende = vendeLaClase(actual.claseDeUso);
  return {
    productoId: actual.id,
    versionEsperada: pedido.versionEsperada,
    nombre: pedido.nombre,
    nombreDeCocina: vende ? (pedido.nombreDeCocina ?? actual.nombreDeCocina) : null,
    descripcionEnCarta: vende ? actual.descripcionEnCarta : null,
    codigo: pedido.codigo ?? actual.codigo,
    codigoDeBarras: pedido.codigoDeBarras ?? actual.codigoDeBarras,
    alicuota: admiteAlicuotaLaClase(actual.claseDeUso)
      ? (pedido.alicuota ?? actual.alicuota)
      : null,
  };
}

/**
 * La sección de la carta que se quiere para el producto, tal como ya la decidía `entradaDeEditarProducto` (si la clase no se vende, ninguna): ahora es el pedido a
 * `editarSeccionDeCartaDeProducto`, con `versionEsperada` la que dejó la escritura de `editarProducto` que la precede (no la que vio la pantalla: esta es la
 * SEGUNDA de las tres escrituras de la misma acción «Guardar», ver `entradaDeEditarFotoDeProducto` para la tercera).
 */
export function entradaDeEditarSeccionDeCartaDeProducto(
  pedido: PedidoDeLaFicha,
  actual: ProductoParaEditar,
  versionEsperada: number,
): Readonly<{ productoId: string; versionEsperada: number; seccionDeCartaId: string | null }> {
  const vende = vendeLaClase(actual.claseDeUso);
  return {
    productoId: actual.id,
    versionEsperada,
    seccionDeCartaId: vende ? (pedido.seccionDeCartaId ?? actual.seccionDeCartaId) : null,
  };
}

/**
 * La foto de un producto en la carta en línea (DEC-CAT-044): caso de uso APARTE (`editarFotoDeProducto`, del módulo carta, no `editarProducto`;
 * dueño, 13/12/2026). Vive hoy en la misma pantalla que la ficha (la reubicación a «Carta en línea» está pendiente de diseño), así que se parsea
 * del mismo crudo, con su propio esquema chico.
 */
const FORMA_DE_LA_FOTO = z.object({ foto: opcional, fotoVisible: z.boolean().optional() });

/** La foto pegada: ausente conserva (`undefined`), vacía la quita (`null`), y si trae algo se lee con `leerDireccionPegada` y viaja en PARTES, nunca como dirección (igual que el logo y la portada de la carta). */
function fotoPegada(
  pegada: string | undefined,
): Resultado<PartesDeDireccion | null | undefined, "PEDIDO_INVALIDO"> {
  if (pegada === undefined) return ok(undefined);
  if (pegada.trim() === "") return ok(null);
  const leida = leerDireccionPegada(pegada);
  return leida.ok ? ok(leida.valor.partes) : err("PEDIDO_INVALIDO");
}

/** Lo que pide la pantalla al guardar la foto; ver `fotoPegada` (ausente conserva, vacía la quita). */
export type PedidoDeLaFoto = Readonly<{
  foto?: PartesDeDireccion | null | undefined;
  fotoVisible?: boolean | undefined;
}>;

export function leerElPedidoDeLaFoto(crudo: unknown): Resultado<PedidoDeLaFoto, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DE_LA_FOTO, crudo);
  if (!forma.ok) return err("PEDIDO_INVALIDO");
  const laFoto = fotoPegada(forma.valor.foto);
  if (!laFoto.ok) return laFoto;
  return ok({
    ...(laFoto.valor === undefined ? {} : { foto: laFoto.valor }),
    fotoVisible: forma.valor.fotoVisible,
  });
}

/**
 * El pedido a `editarFotoDeProducto` (carta): TERCERA de las tres escrituras de la misma acción «Guardar», con `versionEsperada` la que dejó
 * `editarSeccionDeCartaDeProducto` (no la que vio la pantalla ni la que dejó `editarProducto`).
 */
export function entradaDeEditarFotoDeProducto(
  pedido: PedidoDeLaFoto,
  productoId: string,
  versionEsperada: number,
): EntradaDeEditarFotoDeProducto {
  return { productoId, versionEsperada, ...pedido };
}
