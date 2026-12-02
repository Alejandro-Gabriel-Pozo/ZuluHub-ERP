import "server-only";
import { revalidatePath } from "next/cache";
import type { ErrorPublico } from "../../../src/capacidades/experiencia/respuesta";
import {
  darDeAltaRapidaElProducto,
  type DependenciasDeAltaRapidaWeb,
  type ResultadoDeAltaRapida,
} from "../../../src/composicion/alta-rapida-de-producto-web";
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
