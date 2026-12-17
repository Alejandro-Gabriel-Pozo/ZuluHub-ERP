import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  asignarCodigosDeProductoWeb,
  listarProductosSinCodigo,
  type DependenciasDeCodigosDeProductoWeb,
  type ProductoSinCodigo,
} from "../../../src/composicion/codigos-de-producto-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeCodigoDeProducto } from "../../../src/modulos/catalogo/publico";
import { RUTA_DE_LOS_CODIGOS } from "../ui/plantillas/catalogo/modelo-de-codigos-de-producto";
import { RUTA_DE_PRODUCTOS } from "../ui/plantillas/catalogo/filtros-de-productos";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Códigos de producto» (17/12/2026): la lectura de los productos sin código y la acción de asignarlos. Fina a propósito (ADR-015, punto 2): resuelve QUIÉN y DÓNDE actúa (`conLaEmpresa`: sesión, origen propio
 * y empresa elegida, nunca los que diga el navegador) y llama a `src/composicion/codigos-de-producto-web.ts`, donde se prueba el resto. El permiso (`productos.editar`) y la validez de cada código los
 * decide el servidor, dentro de la transacción: la pantalla no valida nada.
 */

const dependencias: DependenciasDeCodigosDeProductoWeb = {
  casosDeUsoDeCatalogo: web.casosDeUsoDeCatalogo,
  consultas: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Los productos activos sin código (hasta una página). */
export function cargarLosProductosSinCodigo(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly ProductoSinCodigo[]>> {
  return listarProductosSinCodigo(dependencias, contexto);
}

/** Lo que devuelve la acción: el error del pedido entero (ya traducido) o el resultado de cada fila, en el orden en que llegaron. */
export type ResultadoDeLaAsignacionDeCodigos = Readonly<
  | { error: import("../../../src/capacidades/experiencia/respuesta").ErrorPublico }
  | { error: null; resultados: readonly ResultadoDeCodigoDeProducto[] }
>;

/** Asigna los códigos del lote y vuelve a leer la lista (las filas guardadas salen) y la de productos. */
export async function asignarLosCodigos(filas: unknown): Promise<ResultadoDeLaAsignacionDeCodigos> {
  const respuesta = await conLaEmpresa((contexto) =>
    asignarCodigosDeProductoWeb(dependencias, contexto, filas),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_LOS_CODIGOS);
  revalidatePath(RUTA_DE_PRODUCTOS);
  return { error: null, resultados: respuesta.dato };
}
