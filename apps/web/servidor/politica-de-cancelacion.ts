import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  guardarPolitica,
  verPolitica,
  type DependenciasDePoliticaDeCancelacionWeb,
  type PoliticaParaLaPantalla,
} from "../../../src/composicion/politica-de-cancelacion-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { sucursalDeTrabajo } from "./reservas";
import { dependenciasDeSesion } from "./sesion";

/** El servidor de «Política de cancelación». La empresa y la persona salen de la sesión; la sucursal, del dispositivo. */
const dependencias: DependenciasDePoliticaDeCancelacionWeb = {
  consultas: web.consultasDeReservas,
  casos: web.politicaDeCancelacion,
  respuesta: dependenciasDeSesion.respuesta,
};

export async function cargarLaPolitica(
  contexto: ContextoOperativo,
): Promise<Respuesta<PoliticaParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verPolitica(dependencias, contexto, sucursal.dato) : sucursal;
}

export function verLaPolitica(): Promise<Respuesta<PoliticaParaLaPantalla>> {
  return conLaEmpresa((contexto) => cargarLaPolitica(contexto));
}

export function guardarLaPolitica(
  pedido: unknown,
): Promise<Respuesta<Readonly<{ politicaId: string }>>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    return sucursal.ok ? guardarPolitica(dependencias, contexto, sucursal.dato, pedido) : sucursal;
  });
}
