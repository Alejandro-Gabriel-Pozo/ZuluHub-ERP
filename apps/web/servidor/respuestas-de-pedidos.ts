import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  listarLasRespuestasDePedidos,
  urlDelAdjuntoRecibido,
  type DependenciasDeRespuestasDePedidosWeb,
  type RespuestaParaLaPantalla,
} from "../../../src/composicion/respuestas-de-pedidos-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/** «Respuestas a los pedidos de pago»: la lectura para la página. Fina a propósito (ADR-015): la empresa y la persona salen de la SESIÓN y el permiso lo decide el servidor. */

const dependencias: DependenciasDeRespuestasDePedidosWeb = {
  consultas: web.consultasDeCompras,
  casosDeUso: web.casosDeUsoDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

export function cargarLasRespuestasDePedidos(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly RespuestaParaLaPantalla[]>> {
  return listarLasRespuestasDePedidos(dependencias, contexto);
}

export async function urlDeDescargaDelRecibido(
  respuestaId: unknown,
  adjuntoId: unknown,
): Promise<string | null> {
  const r = await conLaEmpresa(async (contexto) => ({
    ok: true as const,
    dato: await urlDelAdjuntoRecibido(dependencias, contexto, respuestaId, adjuntoId),
  }));
  return r.ok ? r.dato : null;
}
