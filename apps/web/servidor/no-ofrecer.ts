import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  noOfrecerHoyUnRenglon,
  verLosProductosFueraDeLaCarta,
  type DependenciasDeNoOfrecerWeb,
} from "../../../src/composicion/no-ofrecer-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { rutaDeLaSeccion } from "../ui/plantillas/catalogo/modelo-de-secciones";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { elLocal } from "./ocultar";
import { dependenciasDeSesion } from "./sesion";

/**
 * «No ofrecer hoy» en la pantalla de una sección (0174): la lectura de qué productos están fuera de la carta en el local y las acciones de sacar y volver a ofrecer. Finas a propósito (ADR-015, punto 2): resuelven
 * QUIÉN y DÓNDE actúa (`conLaEmpresa` y la sucursal elegida) y llaman a `src/composicion/no-ofrecer-web.ts`, donde se prueba el resto. El local lo fija el SERVIDOR (`elLocal`, la sucursal con la que
 * trabaja la sesión): nunca el navegador. El permiso lo decide el servidor dentro de la transacción; la pantalla no replica ninguna regla. El producto y el estado que se quiere (sacar o volver a ofrecer) los manda
 * el botón tocado: repetirlo no duplica ni deshace (fija un estado, no alterna), y lo que importa (permiso, local, empresa, producto de la empresa) lo decide el servidor.
 */

const dependencias: DependenciasDeNoOfrecerWeb = {
  casosDeUso: web.casosDeUsoDeCatalogo,
  consultas: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Lo que la pantalla de la sección necesita para marcar sus productos: si hay un local con el que se trabaja y cuáles están fuera de la carta en él. */
export type FueraDeLaCartaParaLaPantalla = Readonly<{
  hayLocal: boolean;
  productoIds: ReadonlySet<string>;
}>;

/** Si no se puede leer (módulo sin activar, sin `vidrieras.ver`, falla), la pantalla sigue sin los botones (cierra ante la duda). */
export async function cargarLosFueraDeLaCarta(
  contexto: ContextoOperativo,
): Promise<Respuesta<FueraDeLaCartaParaLaPantalla>> {
  const local = await elLocal(contexto);
  const leidos = await verLosProductosFueraDeLaCarta(dependencias, contexto, local);
  return leidos.ok
    ? { ok: true, dato: { hayLocal: local !== null, productoIds: new Set(leidos.dato) } }
    : leidos;
}

/** El toque de «No ofrecer hoy» o «Volver a ofrecer» de un producto de la sección; la pantalla vuelve a pedirse con éxito o sin él. */
export async function noOfrecerHoyEnLaSeccion(
  seccionId: string,
  productoId: string,
  fuera: boolean,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(async (contexto) =>
    noOfrecerHoyUnRenglon(dependencias, contexto, await elLocal(contexto), {
      renglon: { tipo: "PRODUCTO", id: productoId },
      fuera,
    }),
  );
  revalidatePath(rutaDeLaSeccion(seccionId));
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}
