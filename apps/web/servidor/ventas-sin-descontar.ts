import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import {
  ajustarUnaVentaPendiente,
  descontarUnaVentaPendiente,
  ventasSinDescontar,
  type DependenciasDeSinDescontarWeb,
  type ResultadoDeDescontar,
  type SinDescontarParaLaPantalla,
} from "../../../src/composicion/ventas-sin-descontar-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { laSucursalDeStock } from "./stock";

/** «Ventas sin descontar» (DEC-STK-030): fina a propósito (ADR-015). La sucursal es la elegida en el dispositivo, validada contra el alcance; el permiso y las reglas los decide el servidor. */

const dependencias: DependenciasDeSinDescontarWeb = {
  consultas: web.consultasDeStock,
  tickets: web.consultaDePlatosCompartidosAnulados,
  casosDeUso: web.casosDeUsoDeStock,
  respuesta: dependenciasDeSesion.respuesta,
};

/** El rechazo por permiso sale con su nombre, para saber a quién pedírselo (DEC-PAN-138). */
async function diciendoElPermiso<D>(
  contexto: ContextoOperativo,
  respuesta: Respuesta<D>,
  accion: ClaveAccion,
): Promise<Respuesta<D>> {
  return respuesta.ok
    ? respuesta
    : {
        ...respuesta,
        error: await errorConElPermisoQueFalta(contexto, respuesta.error, [accion]),
      };
}

export async function cargarLasVentasSinDescontar(
  contexto: ContextoOperativo,
): Promise<Respuesta<SinDescontarParaLaPantalla>> {
  const sucursal = await laSucursalDeStock(contexto);
  if (!sucursal.ok) return diciendoElPermiso(contexto, sucursal, "stock.ver");
  return diciendoElPermiso(
    contexto,
    await ventasSinDescontar(dependencias, contexto, sucursal.dato),
    "stock.ver",
  );
}

export function descontarLaVentaPendiente(
  pendienteId: string,
  confirmar: boolean,
): Promise<Respuesta<ResultadoDeDescontar>> {
  return conLaEmpresa(async (contexto) =>
    diciendoElPermiso(
      contexto,
      await descontarUnaVentaPendiente(dependencias, contexto, {
        pendienteId,
        ...(confirmar ? { confirmar: "1" } : {}),
      }),
      "stock.ajustar",
    ),
  );
}

export function ajustarLaVentaPendiente(
  pendienteId: string,
): Promise<Respuesta<Readonly<{ hecho: true }>>> {
  return conLaEmpresa(async (contexto) =>
    diciendoElPermiso(
      contexto,
      await ajustarUnaVentaPendiente(dependencias, contexto, { pendienteId }),
      "stock.ajustar",
    ),
  );
}
