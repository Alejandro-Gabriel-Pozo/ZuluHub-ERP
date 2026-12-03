import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ErrorPublico } from "../../../src/capacidades/experiencia/respuesta";
import {
  darDeAltaRapidaElProducto,
  darDeAltaRapidaLasFilas,
  type DependenciasDeAltaRapidaWeb,
  type ResultadoDeAltaRapida,
} from "../../../src/composicion/alta-rapida-de-producto-web";
import { RUTA_DE_PRODUCTOS } from "../ui/plantillas/catalogo/filtros-de-productos";
import { RUTA_DE_RECETAS } from "../ui/plantillas/recetas/filtros-de-recetas";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/**
 * El alta rápida de un producto de la cocina (DEC-PRO-011): la acción de «Nuevo producto» dentro de la hoja de ingredientes. Fina a propósito (ADR-015, punto 2): resuelve QUIÉN y DÓNDE
 * actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida, nunca los que diga el navegador) y llama a `src/composicion/alta-rapida-de-producto-web.ts`, donde se prueba el resto.
 * Los permisos (`productos.crear` y `articulos.controlar`) y la validez de cada dato los decide el servidor, dentro de las transacciones: la pantalla no valida nada. Del formulario solo se toman
 * las cuatro claves que declara la acción. La clave de creación la genera la pantalla por cada intento de alta (un identificador que el servidor valida): repetir con la misma no duplica
 * y con otro contenido se rechaza; como el producto es de la empresa del servidor, una clave ajena no pisa nada.
 */

const dependencias: DependenciasDeAltaRapidaWeb = {
  casosDeUsoDeCatalogo: web.casosDeUsoDeCatalogo,
  casosDeUsoDeStock: web.casosDeUsoDeStock,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Lo que devuelve la acción: el error ya traducido, o lo que quedó (`controlado: false` cuando no se pudo dejar controlando stock). */
export type ResultadoDeLaAltaRapida = Readonly<
  { error: ErrorPublico } | { error: null; producto: ResultadoDeAltaRapida }
>;

export async function darDeAltaRapidaDeUnProducto(
  datos: FormData,
): Promise<ResultadoDeLaAltaRapida> {
  const respuesta = await conLaEmpresa((contexto) =>
    darDeAltaRapidaElProducto(dependencias, contexto, {
      claveDeCreacion: textoDe(datos, "claveDeCreacion"),
      claseDeUso: textoDe(datos, "claseDeUso"),
      unidadBaseId: textoDe(datos, "unidadBaseId"),
      nombre: textoDe(datos, "nombre"),
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  // La pantalla de la receta vuelve a leer lo que se ofrece (con la unidad que el servidor fija para el producto nuevo) en la misma respuesta de la acción.
  revalidatePath(RUTA_DE_RECETAS, "layout");
  return { error: null, producto: respuesta.dato };
}

/** Lo que devuelve la carga rápida cuando no terminó del todo: el resultado de cada fila, en el orden en que llegaron (el error ya traducido o lo que quedó), o un error del pedido entero. */
export type ResultadoDeLaCargaRapida = Readonly<
  { error: ErrorPublico } | { error: null; filas: readonly ResultadoDeLaAltaRapida[] }
>;

/**
 * La carga rápida de productos (DEC-PRO-013): da de alta cada fila con la misma alta rápida de siempre y devuelve el resultado de cada una. Si TODAS quedaron bien (y ninguna falta controlar), el
 * servidor lleva a la lista de productos; si no, la pantalla se queda con las filas que fallaron y su error. Cada fila lleva su clave de creación: repetir el envío no duplica.
 */
export async function darDeAltaRapidaDeLasFilas(filas: unknown): Promise<ResultadoDeLaCargaRapida> {
  const respuesta = await conLaEmpresa((contexto) =>
    darDeAltaRapidaLasFilas(dependencias, contexto, filas),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_PRODUCTOS);
  revalidatePath(RUTA_DE_RECETAS, "layout");
  const delServidor = respuesta.dato.map((f): ResultadoDeLaAltaRapida =>
    f.ok ? { error: null, producto: f.dato } : { error: f.error },
  );
  const terminoBien = delServidor.every((f) => f.error === null && !f.producto.sinControlar);
  if (terminoBien) redirect(RUTA_DE_PRODUCTOS);
  return { error: null, filas: delServidor };
}
