import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cortesiasDeVentasParaLaPantalla,
  type CortesiasDeVentasParaLaPantalla,
  type DependenciasDeCortesiasDeVentasWeb,
} from "../../../src/composicion/cortesias-de-ventas-web";
import { periodoDeAnulaciones } from "../../../src/composicion/anulaciones-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * La lectura de «Cortesías» de ventas para la página. Fina, como `anulaciones.ts`: la sucursal es la de la dirección o, sin ella, la elegida en este dispositivo (sin ninguna no se consulta: nunca «todas»), y lo demás se prueba en
 * `src/composicion/cortesias-de-ventas-web.ts`. El contexto (persona y empresa) lo resuelve la página. La consulta vuelve a validar el permiso y que la sucursal pedida esté en el alcance de quien pide.
 */

const dependencias: DependenciasDeCortesiasDeVentasWeb = {
  consultas: web.consultasDeVentas,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

export type CortesiasDeVentasDeLaPagina = Readonly<{
  /** Las sucursales que la persona puede elegir. */
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  /** La que se mira; `""` si todavía no hay ninguna elegida. */
  sucursalId: string;
  desde: string;
  hasta: string;
  /** `null`: sin sucursal no se consulta. */
  cortesias: Respuesta<CortesiasDeVentasParaLaPantalla> | null;
}>;

export async function cortesiasDeVentasDeLaPagina(
  contexto: ContextoOperativo,
  pedido: Readonly<{
    sucursal?: string | undefined;
    desde?: string | undefined;
    hasta?: string | undefined;
  }>,
): Promise<Respuesta<CortesiasDeVentasDeLaPagina>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  const sucursalId = pedido.sucursal || sucursal.dato.efectiva;
  const periodo = periodoDeAnulaciones(contexto, pedido);
  // Una que no está entre las elegibles no se consulta ni se muestra como elegida.
  const elegida = sucursal.dato.elegibles.some((s) => s.id === sucursalId) ? sucursalId : "";
  const cortesias =
    elegida === ""
      ? null
      : await cortesiasDeVentasParaLaPantalla(dependencias, contexto, {
          sucursalId: elegida,
          ...periodo,
        });
  return {
    ok: true,
    dato: {
      sucursales: sucursal.dato.elegibles.map((s) => ({ id: s.id, nombre: s.nombre })),
      sucursalId: elegida,
      ...periodo,
      cortesias:
        cortesias === null || cortesias.ok
          ? cortesias
          : {
              ok: false,
              error: await errorConElPermisoQueFalta(contexto, cortesias.error, [
                "informe_de_cortesias.ver",
              ]),
            },
    },
  };
}
