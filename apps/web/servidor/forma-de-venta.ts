import "server-only";
import { revalidatePath } from "next/cache";
import {
  cambiarLaFormaDeVentaDelProducto,
  type DependenciasDeFormaDeVentaWeb,
} from "../../../src/composicion/forma-de-venta-web";
import { rutaDeLaFicha } from "../ui/plantillas/catalogo/modelo-de-ficha-de-producto";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Cómo se vende» de un producto, de la ficha (solo fracciones). Fina a propósito (ADR-015, punto 2): resuelve QUIÉN y DÓNDE actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida, nunca los
 * que diga el navegador) y llama a `src/composicion/forma-de-venta-web.ts`, donde se prueba el resto. El permiso, la perilla del plan y las condiciones las decide el servidor dentro de la transacción: la
 * pantalla no replica ninguna regla. El producto y la versión que se vio los fija la página al armar la acción (`bind`); repetirla no duplica ni deshace (fija un estado, no alterna).
 */

const dependencias: DependenciasDeFormaDeVentaWeb = {
  casosDeUso: web.casosDeUsoDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Pone las fracciones pedidas (lista vacía: «por unidad»); si sale bien, se vuelve a pedir su ficha y la lista; si no, devuelve el error ya traducido. */
export async function cambiarLaFormaDeVenta(
  productoId: string,
  versionEsperada: number,
  porciones: readonly number[],
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    cambiarLaFormaDeVentaDelProducto(dependencias, contexto, {
      productoId,
      versionEsperada,
      porciones,
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(rutaDeLaFicha(respuesta.dato.productoId));
  revalidatePath("/catalogo/productos");
  return { error: null };
}
