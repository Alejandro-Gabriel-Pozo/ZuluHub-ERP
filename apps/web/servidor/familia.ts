import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  agregarALaFamilia,
  cambiarElNombreEnLaFamilia,
  guardarLosInterruptores,
  quitarDeLaFamilia,
  verLaFamilia,
  verLosCandidatosDeFamilia,
  type CandidatosDeFamilia,
  type DependenciasDeMiembrosDeFamiliaWeb,
  type FamiliaParaLaFicha,
} from "../../../src/composicion/miembros-de-familia-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DE_FAMILIAS, rutaDeLaFamilia } from "../ui/plantillas/catalogo/modelo-de-familias";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * La ficha de una familia de productos: la lectura, los interruptores «Agrupar en la carta» y «Agrupar en el POS», y agregar o quitar un producto. Finas a propósito (ADR-015, punto 2): resuelven
 * QUIÉN y DÓNDE actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida, nunca los que diga el navegador) y llaman a `src/composicion/miembros-de-familia-web.ts`, donde se prueba el resto.
 * El permiso (`productos.ver` / `productos.editar`) lo decide el servidor dentro de la consulta o del caso de uso: la pantalla no valida nada. La familia y la versión que se vio los fija la
 * página al armar la acción (`bind`); lo que viaja en el formulario es solo el producto tocado o los dos interruptores. Repetir no duplica ni deshace (fija un estado) y una versión vieja con otro
 * estado rechaza.
 */

const dependencias: DependenciasDeMiembrosDeFamiliaWeb = {
  casosDeUso: web.casosDeUsoDeCatalogo,
  consultas: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** La familia con sus productos, con el contexto que ya resolvió la página. */
export function cargarLaFamilia(
  contexto: ContextoOperativo,
  familiaId: string,
): Promise<Respuesta<FamiliaParaLaFicha>> {
  return verLaFamilia(dependencias, contexto, familiaId);
}

/** Una página de los productos que se le pueden agregar a la familia. El texto buscado y la clave de la página vienen de la dirección. */
export function cargarLosCandidatosDeFamilia(
  contexto: ContextoOperativo,
  familiaId: string,
  texto: string,
  despues: string,
): Promise<Respuesta<CandidatosDeFamilia>> {
  return verLosCandidatosDeFamilia(dependencias, contexto, { familiaId, texto, despues });
}

/** Lo que una acción que se queda en la ficha devuelve: siempre vuelve a pedir la página, con éxito o sin él (así lleva la versión vigente). */
function seQuedaEnLaFicha<D>(respuesta: Respuesta<D>, familiaId: string): ResultadoDeAccion {
  revalidatePath(rutaDeLaFamilia(familiaId));
  revalidatePath(RUTA_DE_FAMILIAS);
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}

/** Fija los dos interruptores: las casillas marcadas viajan como `on`, las desmarcadas no viajan (estado que se quiere, no alternar). */
export async function guardarLosInterruptoresDeLaFamilia(
  familiaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    guardarLosInterruptores(dependencias, contexto, {
      familiaId,
      versionEsperada,
      agruparEnCarta: datos.get("agruparEnCarta") === "on",
      agruparEnPos: datos.get("agruparEnPos") === "on",
      mayorPrecioPrimero: datos.get("mayorPrecioPrimero") === "on",
      // La forma elegida viaja solo si se eligió una; lo que no sea una de las tres lo rechaza el servidor (pedido inválido).
      ...(typeof datos.get("formaEnLaCarta") === "string" && datos.get("formaEnLaCarta") !== ""
        ? { formaEnLaCarta: datos.get("formaEnLaCarta") }
        : {}),
    }),
  );
  return seQuedaEnLaFicha(respuesta, familiaId);
}

/** Quita el producto de la familia; vuelve a pedir la ficha con la versión nueva. */
export async function quitarElProductoDeLaFamilia(
  familiaId: string,
  productoId: string,
  versionEsperada: number,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    quitarDeLaFamilia(dependencias, contexto, { familiaId, productoId, versionEsperada }),
  );
  return seQuedaEnLaFicha(respuesta, familiaId);
}

/** Pone, cambia o quita el nombre del producto dentro de la familia: un campo vacío (o solo espacios) deja el nombre completo; la validez la decide el caso de uso. Se queda en la ficha. */
export async function cambiarElNombreDelProductoEnLaFamilia(
  familiaId: string,
  productoId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const escrito = datos.get("nombreEnLaFamilia");
  const nombre = typeof escrito === "string" && escrito.trim() !== "" ? escrito : null;
  const respuesta = await conLaEmpresa((contexto) =>
    cambiarElNombreEnLaFamilia(dependencias, contexto, {
      familiaId,
      productoId,
      versionEsperada,
      nombreEnLaFamilia: nombre,
    }),
  );
  return seQuedaEnLaFicha(respuesta, familiaId);
}

/** Agrega el producto tocado (el valor de `agregar`) a la familia; si sale bien (o ya estaba), vuelve a la ficha; si no, devuelve el error ya traducido. */
export async function agregarElProductoALaFamilia(
  familiaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const productoId = datos.get("agregar");
  const respuesta = await conLaEmpresa((contexto) =>
    agregarALaFamilia(dependencias, contexto, {
      familiaId,
      productoId: typeof productoId === "string" ? productoId : "",
      versionEsperada,
    }),
  );
  const resultado = seQuedaEnLaFicha(respuesta, familiaId);
  if (resultado.error === null) redirect(rutaDeLaFamilia(familiaId));
  return resultado;
}
