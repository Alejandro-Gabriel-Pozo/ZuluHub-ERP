import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  marcarRevisadaDesdeLaPantalla,
  paraRevisarParaLaPantalla,
  type DependenciasDeParaRevisarWeb,
  type ParaRevisarEnLaPantalla,
} from "../../../src/composicion/para-revisar-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DE_PARA_REVISAR } from "../ui/plantillas/para-revisar/ruta-de-para-revisar";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * La lectura de «Para revisar» para la página. La sucursal es la de la dirección o, sin ella, la elegida en este dispositivo (sin ninguna no se
 * consulta: nunca «todas»). La consulta vuelve a validar el permiso y que la sucursal esté en el alcance de quien pide.
 */

const dependencias: DependenciasDeParaRevisarWeb = {
  consultas: web.consultasDeRevision,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

export type ParaRevisarDeLaPagina = Readonly<{
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  /** La que se mira; `""` si todavía no hay ninguna elegida. */
  sucursalId: string;
  /** `null`: sin sucursal no se consulta. */
  pagina: Respuesta<ParaRevisarEnLaPantalla> | null;
}>;

export async function paraRevisarDeLaPagina(
  contexto: ContextoOperativo,
  pedido: Readonly<{ sucursal?: string | undefined; antesDe?: string | undefined }>,
): Promise<Respuesta<ParaRevisarDeLaPagina>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  const sucursalId = pedido.sucursal || sucursal.dato.efectiva;
  const elegida = sucursal.dato.elegibles.some((s) => s.id === sucursalId) ? sucursalId : "";
  const pagina =
    elegida === ""
      ? null
      : await paraRevisarParaLaPantalla(dependencias, contexto, {
          sucursalId: elegida,
          ...(pedido.antesDe === undefined ? {} : { antesDe: pedido.antesDe }),
        });
  return {
    ok: true,
    dato: {
      sucursales: sucursal.dato.elegibles.map((s) => ({ id: s.id, nombre: s.nombre })),
      sucursalId: elegida,
      pagina:
        pagina === null || pagina.ok
          ? pagina
          : {
              ok: false,
              error: await errorConElPermisoQueFalta(contexto, pagina.error, ["para_revisar.ver"]),
            },
    },
  };
}

/** La clave de idempotencia de cada botón, creada por vista: un doble clic o un reintento son una sola marca. */
export const nuevaClaveDeRevision = (): string => crypto.randomUUID();

export async function marcarRevisada(
  pedido: Readonly<{
    sucursalId: string;
    id: string;
    revisada: boolean;
    numeroVisto: number;
    claveIdempotencia: string;
  }>,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    marcarRevisadaDesdeLaPantalla(
      { casos: web.casosDeUsoDeRevision, respuesta: dependenciasDeSesion.respuesta },
      contexto,
      pedido,
    ),
  );
  // También si no salió: la lista se vuelve a pedir para que se vea cómo quedó.
  revalidatePath(RUTA_DE_PARA_REVISAR);
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}
