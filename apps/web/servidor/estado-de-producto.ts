import "server-only";
import { revalidatePath } from "next/cache";
import {
  cambiarElEstadoDelProducto,
  type DependenciasDeEstadoDeProductoWeb,
} from "../../../src/composicion/estado-de-producto-web";
import { rutaDeLaFicha } from "../ui/plantillas/catalogo/modelo-de-ficha-de-producto";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * Desactivar y reactivar un producto, de la ficha. Fina a propósito (ADR-015, punto 2): resuelve QUIÉN y DÓNDE actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida, nunca los que
 * diga el navegador) y llama a `src/composicion/estado-de-producto-web.ts`, donde se prueba el resto. El permiso (`productos.desactivar` / `productos.reactivar`) y las condiciones (existencia,
 * conteo abierto) las decide el servidor dentro de la transacción: la pantalla no replica ninguna regla. El producto y el ESTADO que se quiere los fija la página al armar la acción (`bind`);
 * repetirla no duplica ni deshace (fija un estado, no alterna).
 */

const dependencias: DependenciasDeEstadoDeProductoWeb = {
  casosDeUso: web.casosDeUsoDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Pone el producto en el estado pedido; si sale bien, se vuelve a pedir su ficha y la lista; si no, devuelve el error ya traducido. */
export async function cambiarElEstado(
  productoId: string,
  activo: boolean,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    cambiarElEstadoDelProducto(dependencias, contexto, { productoId, activo }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(rutaDeLaFicha(respuesta.dato.productoId));
  revalidatePath("/catalogo/productos");
  return { error: null };
}
