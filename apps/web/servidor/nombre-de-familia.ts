import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  crearLaFamilia,
  renombrarLaFamilia,
  type DependenciasDeNombreDeFamiliaWeb,
} from "../../../src/composicion/nombre-de-familia-web";
import { RUTA_DE_FAMILIAS, rutaDeLaFamilia } from "../ui/plantillas/catalogo/modelo-de-familias";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Nueva familia» y «Renombrar» una familia de productos. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN y DÓNDE actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida, nunca los
 * que diga el navegador) y llaman a `src/composicion/nombre-de-familia-web.ts`, donde se prueba el resto. El permiso (`productos.editar`) lo decide el caso de uso: la pantalla no valida nada.
 * La clave de creación, o la familia y la versión que se vio, las fija la página al armar la acción (`bind`): lo único que viaja en el formulario es el nombre.
 */

const dependencias: DependenciasDeNombreDeFamiliaWeb = {
  casosDeUso: web.casosDeUsoDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/**
 * La clave de creación de UN intento de alta de una familia: la fija la página al abrirse. Recargar la página es otro intento (otra clave); reenviar el mismo formulario es el mismo. Previene: que
 * un doble toque o un reintento por red cortada creen dos familias. Chequeo: `test/web/familias-nombre-pagina.test.ts` (la acción llega ligada a una clave nueva por apertura).
 */
export const nuevaClaveDeFamilia = (): string => crypto.randomUUID();

/** Crea la familia; si sale bien, vuelve a la lista; si no, devuelve el error ya traducido. */
export async function darDeAltaLaFamilia(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    crearLaFamilia(dependencias, contexto, { claveDeCreacion, nombre: textoDe(datos, "nombre") }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_FAMILIAS);
  redirect(RUTA_DE_FAMILIAS);
}

/** Renombra la familia con la versión que se vio; si sale bien, vuelve a la ficha; si no, devuelve el error ya traducido. */
export async function guardarElNombreDeLaFamilia(
  familiaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    renombrarLaFamilia(dependencias, contexto, {
      familiaId,
      versionEsperada,
      nombre: textoDe(datos, "nombre"),
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_FAMILIAS);
  revalidatePath(rutaDeLaFamilia(familiaId));
  redirect(rutaDeLaFamilia(familiaId));
}
