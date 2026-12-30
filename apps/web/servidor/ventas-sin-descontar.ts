import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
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
import { dependenciasDeSesion } from "./sesion";
import { laSucursalDeStock } from "./stock";

/** «Ventas sin descontar» (DEC-STK-030): fina a propósito (ADR-015). La sucursal es la elegida en el dispositivo, validada contra el alcance; el permiso y las reglas los decide el servidor. */

const dependencias: DependenciasDeSinDescontarWeb = {
  consultas: web.consultasDeStock,
  tickets: web.consultaDePlatosCompartidosAnulados,
  casosDeUso: web.casosDeUsoDeStock,
  respuesta: dependenciasDeSesion.respuesta,
};

export async function cargarLasVentasSinDescontar(
  contexto: ContextoOperativo,
): Promise<Respuesta<SinDescontarParaLaPantalla>> {
  const sucursal = await laSucursalDeStock(contexto);
  if (!sucursal.ok) return sucursal;
  return ventasSinDescontar(dependencias, contexto, sucursal.dato);
}

export function descontarLaVentaPendiente(
  pendienteId: string,
  confirmar: boolean,
): Promise<Respuesta<ResultadoDeDescontar>> {
  return conLaEmpresa((contexto) =>
    descontarUnaVentaPendiente(dependencias, contexto, {
      pendienteId,
      ...(confirmar ? { confirmar: "1" } : {}),
    }),
  );
}

export function ajustarLaVentaPendiente(
  pendienteId: string,
): Promise<Respuesta<Readonly<{ hecho: true }>>> {
  return conLaEmpresa((contexto) =>
    ajustarUnaVentaPendiente(dependencias, contexto, { pendienteId }),
  );
}
