import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cambiarElSaleEnLaCarta,
  verElSaleEnLaCarta,
  type DependenciasDeSaleEnLaCartaWeb,
} from "../../../src/composicion/sale-en-la-carta-web";
import { respuestaGenericaDeVentas } from "../../../src/composicion/errores-de-ventas";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { SaleEnLaCartaDeUnaPromocion } from "../../../src/modulos/catalogo/publico";
import { RUTA_DE_PROMOCIONES } from "../ui/plantillas/promociones/modelo-de-lista-de-promociones";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * «Sale en la carta» de una promoción (E8-T10, PR-E3): lo que la pantalla de editar lee y la acción que lo cambia. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN y DÓNDE actúa
 * (`conLaEmpresa`) y llaman a `src/composicion/sale-en-la-carta-web.ts`, donde se prueba el resto. El local es el elegido en este dispositivo (cookie validada contra los que la persona
 * puede elegir, `sucursalDelPedido`), nunca el que diga el navegador; sin ninguno, el genérico (nunca se asume «todos»). El permiso, el alcance y la perilla los decide el caso de uso.
 */

const dependencias: DependenciasDeSaleEnLaCartaWeb = {
  casosDeUsoDeCatalogo: web.casosDeUsoDeCatalogo,
  consultasDeCatalogo: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

/** El local con el que trabaja la persona, o el genérico si no hay ninguno. */
async function elLocal(contexto: ContextoOperativo): Promise<Respuesta<string>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  return sucursal.dato.efectiva === ""
    ? respuestaGenericaDeVentas()
    : { ok: true, dato: sucursal.dato.efectiva };
}

/** «Sale en la carta» de las promociones del local elegido, con el contexto que ya resolvió la página. */
export async function cargarElSaleEnLaCarta(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly SaleEnLaCartaDeUnaPromocion[]>> {
  const local = await elLocal(contexto);
  if (!local.ok) return local;
  return verElSaleEnLaCarta(dependencias, contexto, local.dato);
}

/** Prende o apaga que la promoción salga en la carta del local elegido. `crudo`: `{ promocionId, sale, seccionId }`. Fija un estado: repetirlo no duplica ni deshace. */
export async function cambiarElSaleEnLaCartaDeUnaPromocion(
  crudo: unknown,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    const local = await elLocal(contexto);
    if (!local.ok) return local;
    return cambiarElSaleEnLaCarta(dependencias, contexto, local.dato, crudo);
  });
  if (respuesta.ok) revalidatePath(RUTA_DE_PROMOCIONES);
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}
