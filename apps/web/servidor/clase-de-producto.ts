import "server-only";
import { revalidatePath } from "next/cache";
import {
  cambiarLaClaseDelProducto,
  type DependenciasDeClaseDeProductoWeb,
} from "../../../src/composicion/clase-de-producto-web";
import { rutaDeLaFicha } from "../ui/plantillas/catalogo/modelo-de-ficha-de-producto";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Cambiar clase» de un producto, de la ficha (vendible <-> reventa). Fina a propósito (ADR-015, punto 2): resuelve QUIÉN y DÓNDE actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida,
 * nunca los que diga el navegador) y llama a `src/composicion/clase-de-producto-web.ts`, donde se prueba el resto. El permiso (`productos.editar`) y las condiciones (que nada esté atado al producto)
 * las decide el servidor dentro de la transacción: la pantalla no replica ninguna regla. El producto, la clase que se quiere y la versión que se vio los fija la página al armar la acción (`bind`);
 * repetirla no duplica ni deshace (fija una clase, no alterna).
 */

const dependencias: DependenciasDeClaseDeProductoWeb = {
  casosDeUso: web.casosDeUsoDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Pone el producto en la clase pedida; si sale bien, se vuelve a pedir su ficha y la lista; si no, devuelve el error ya traducido. */
export async function cambiarLaClase(
  productoId: string,
  claseNueva: string,
  versionEsperada: number,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    const hecho = await cambiarLaClaseDelProducto(dependencias, contexto, {
      productoId,
      claseNueva,
      versionEsperada,
    });
    // Sin permiso (perdido con la ficha abierta) se nombra cuál pedir (DEC-PAN-138).
    return hecho.ok
      ? hecho
      : {
          ok: false as const,
          error: await errorConElPermisoQueFalta(contexto, hecho.error, ["productos.editar"]),
        };
  });
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(rutaDeLaFicha(respuesta.dato.productoId));
  revalidatePath("/catalogo/productos");
  return { error: null };
}
