import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anulacionesParaLaPantalla,
  periodoDeAnulaciones,
  type AnulacionesParaLaPantalla,
  type DependenciasDeAnulacionesWeb,
} from "../../../src/composicion/anulaciones-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * La lectura de «Anulaciones» para la página. Fina, como `tickets-del-dia.ts`: la sucursal es la de la dirección o, sin ella, la elegida en este dispositivo (sin ninguna no se consulta: nunca «todas»), y lo demás se prueba en
 * `src/composicion/anulaciones-web.ts`. El contexto (persona y empresa) lo resuelve la página. La consulta vuelve a validar el permiso y que la sucursal pedida esté en el alcance de quien pide.
 */

const dependencias: DependenciasDeAnulacionesWeb = {
  consultas: web.consultasDeVentas,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

export type AnulacionesDeLaPagina = Readonly<{
  /** Las sucursales que la persona puede elegir. */
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  /** La que se mira; `""` si todavía no hay ninguna elegida. */
  sucursalId: string;
  desde: string;
  hasta: string;
  /** `null`: sin sucursal no se consulta. */
  informe: Respuesta<AnulacionesParaLaPantalla> | null;
}>;

export async function anulacionesDeLaPagina(
  contexto: ContextoOperativo,
  pedido: Readonly<{
    sucursal?: string | undefined;
    desde?: string | undefined;
    hasta?: string | undefined;
  }>,
): Promise<Respuesta<AnulacionesDeLaPagina>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  const sucursalId = pedido.sucursal || sucursal.dato.efectiva;
  const periodo = periodoDeAnulaciones(contexto, pedido);
  // Una que no está entre las elegibles no se consulta ni se muestra como elegida.
  const elegida = sucursal.dato.elegibles.some((s) => s.id === sucursalId) ? sucursalId : "";
  const informe =
    elegida === ""
      ? null
      : await anulacionesParaLaPantalla(dependencias, contexto, {
          sucursalId: elegida,
          ...periodo,
        });
  return {
    ok: true,
    dato: {
      sucursales: sucursal.dato.elegibles.map((s) => ({ id: s.id, nombre: s.nombre })),
      sucursalId: elegida,
      ...periodo,
      informe:
        informe === null || informe.ok
          ? informe
          : {
              ok: false,
              error: await errorConElPermisoQueFalta(contexto, informe.error, [
                "informe_de_anulaciones.ver",
              ]),
            },
    },
  };
}
