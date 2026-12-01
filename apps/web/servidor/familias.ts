import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cambiarElEstadoDeLaFamilia,
  verLasFamilias,
  type DependenciasDeFamiliasWeb,
  type FamiliaParaLaLista,
} from "../../../src/composicion/familias-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DE_FAMILIAS } from "../ui/plantillas/catalogo/modelo-de-familias";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * La lista de familias de productos: la lectura y el cambio de estado (desactivar y reactivar). Finas a propósito (ADR-015, punto 2): resuelven QUIÉN y DÓNDE actúa (`conLaEmpresa`: sesión, origen
 * propio y empresa elegida, nunca los que diga el navegador) y llaman a `src/composicion/familias-web.ts`, donde se prueba el resto. El permiso (`productos.ver` / `productos.editar`) lo decide el
 * servidor dentro de la consulta o del caso de uso: la pantalla no valida nada. La familia, la versión que se vio y el ESTADO que se quiere los fija la página al armar la acción (`bind`);
 * repetirla no duplica ni deshace (fija un estado, no alterna) y una versión vieja con otro estado rechaza.
 */

const dependencias: DependenciasDeFamiliasWeb = {
  casosDeUso: web.casosDeUsoDeCatalogo,
  consultas: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Las familias de la empresa, con el contexto que ya resolvió la página. */
export function cargarLasFamilias(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly FamiliaParaLaLista[]>> {
  return verLasFamilias(dependencias, contexto);
}

/** Pone la familia en el estado pedido; se queda en la lista y la vuelve a pedir con éxito o sin él (así lleva las versiones vigentes); si no sale, devuelve el error ya traducido. */
export async function cambiarElEstadoDeUnaFamilia(
  familiaId: string,
  versionEsperada: number,
  activa: boolean,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    cambiarElEstadoDeLaFamilia(dependencias, contexto, { familiaId, versionEsperada, activa }),
  );
  revalidatePath(RUTA_DE_FAMILIAS);
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}
