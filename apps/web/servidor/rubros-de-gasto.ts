import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  crearElRubroDeGasto,
  desactivarElRubroDeGasto,
  leerLosRubrosActivos,
  leerLosRubrosDeGasto,
  type DependenciasDeRubrosDeGastoWeb,
  type RubroParaElegir,
  type RubroParaLaPantalla,
} from "../../../src/composicion/rubros-de-gasto-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DE_RUBROS_DE_GASTO } from "../ui/plantillas/compras/rutas-de-compras";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Rubros de gasto» (Compras GS-1): la lectura para la página y el alta y desactivar para las acciones. Finas a propósito (ADR-015, punto 2): la empresa y quién actúa salen de la SESIÓN, nunca del
 * formulario ni de la dirección, y todo lo demás (el permiso `rubros_de_gasto.administrar`, el alcance, la versión, la clave del nombre) lo decide el servidor dentro de su transacción en
 * `src/composicion/rubros-de-gasto-web.ts`. Leer NO escribe. El id del alta y el rubro y la versión de «Desactivar» los liga la página con `bind`: lo único que viaja en un formulario es el nombre.
 */

const dependencias: DependenciasDeRubrosDeGastoWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  consultas: web.consultasDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

/**
 * El id de UN intento de alta de un rubro: la clave de idempotencia, que fija la página al abrirse. Recargar la página es otro intento (otro id); reenviar el mismo formulario es el mismo. Previene:
 * que un doble toque o un reintento por red cortada creen dos rubros. Chequeo: `test/web/rubros-de-gasto-pagina.test.ts` (la acción llega ligada a un id nuevo por apertura).
 */
export const nuevoIdDeRubro = (): string => crypto.randomUUID();

/** Los rubros de la empresa (los desactivados incluidos); solo con `rubros_de_gasto.administrar`: para los demás, el genérico. */
export function cargarLosRubrosDeGasto(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly RubroParaLaPantalla[]>> {
  return leerLosRubrosDeGasto(dependencias, contexto);
}

/** Los rubros ACTIVOS para elegir el de una salida de dinero (solo lectura; `rubros_de_gasto.ver`): para quien no lo tiene, el genérico y la pantalla no ofrece el campo. */
export function cargarLosRubrosActivos(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly RubroParaElegir[]>> {
  return leerLosRubrosActivos(dependencias, contexto);
}

/** Crea el rubro; si sale bien vuelve a pedir la lista; si no, devuelve el error ya traducido. */
export async function darDeAltaElRubroDeGasto(
  id: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    crearElRubroDeGasto(dependencias, contexto, { id, nombre: textoDe(datos, "nombre") }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_RUBROS_DE_GASTO);
  redirect(RUTA_DE_RUBROS_DE_GASTO);
}

/** Desactiva el rubro con la versión que se vio; si sale bien vuelve a pedir la lista; si no, devuelve el error ya traducido. */
export async function desactivarElRubroDeLaPantalla(
  rubroId: string,
  versionEsperada: number,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    desactivarElRubroDeGasto(dependencias, contexto, { rubroId, versionEsperada }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_RUBROS_DE_GASTO);
  redirect(RUTA_DE_RUBROS_DE_GASTO);
}
