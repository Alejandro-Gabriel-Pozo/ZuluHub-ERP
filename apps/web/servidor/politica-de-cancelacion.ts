import "server-only";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  guardarPolitica,
  verPolitica,
  type DependenciasDePoliticaDeCancelacionWeb,
  type PoliticaParaLaPantalla,
} from "../../../src/composicion/politica-de-cancelacion-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { sucursalDeTrabajo } from "./reservas";
import { dependenciasDeSesion } from "./sesion";

/** El servidor de «Política de cancelación». La empresa y la persona salen de la sesión; la sucursal, del dispositivo. */
const dependencias: DependenciasDePoliticaDeCancelacionWeb = {
  consultas: web.consultasDeReservas,
  casos: web.politicaDeCancelacion,
  respuesta: dependenciasDeSesion.respuesta,
};

/** El rechazo por permiso nombra cuál pedir, también si se pierde con la pantalla abierta (DEC-PAN-138). */
async function conElPermiso<T>(
  contexto: ContextoOperativo,
  respuesta: Respuesta<T>,
): Promise<Respuesta<T>> {
  return respuesta.ok
    ? respuesta
    : {
        ok: false,
        error: await errorConElPermisoQueFalta(contexto, respuesta.error, [
          "estadias.configurar_cancelacion",
        ]),
      };
}

/** La sucursal con la que se trabaja; sin ninguna, se pide elegirla (nunca «todas»). */
async function sucursal(contexto: ContextoOperativo): Promise<Respuesta<string>> {
  const elegida = await sucursalDeTrabajo(contexto);
  return elegida.ok && elegida.dato === ""
    ? { ok: false, error: errorDeCodigo("FISCAL_SUCURSAL_NO_ELEGIDA") }
    : elegida;
}

export async function cargarLaPolitica(
  contexto: ContextoOperativo,
): Promise<Respuesta<PoliticaParaLaPantalla>> {
  const donde = await sucursal(contexto);
  return donde.ok
    ? conElPermiso(contexto, await verPolitica(dependencias, contexto, donde.dato))
    : donde;
}

export function verLaPolitica(): Promise<Respuesta<PoliticaParaLaPantalla>> {
  return conLaEmpresa((contexto) => cargarLaPolitica(contexto));
}

export function guardarLaPolitica(
  pedido: unknown,
): Promise<Respuesta<Readonly<{ politicaId: string }>>> {
  return conLaEmpresa(async (contexto) => {
    const donde = await sucursal(contexto);
    return donde.ok
      ? conElPermiso(contexto, await guardarPolitica(dependencias, contexto, donde.dato, pedido))
      : donde;
  });
}
