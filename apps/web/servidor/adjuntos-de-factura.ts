import "server-only";
import {
  adjuntosDeLaFactura,
  descargarElAdjunto,
  type DependenciasDeAdjuntosWeb,
} from "../../../src/composicion/adjuntos-de-factura-web";
import {
  anularElAdjuntoDeFactura,
  confirmarSubidaDeAdjuntoDeFactura,
  pedirSubidaDeAdjuntoDeFactura,
  type DependenciasDeSubidaWeb,
  type ResultadoDeSubida,
  type SubidaParaLaPantalla,
} from "../../../src/composicion/subida-de-adjunto-de-factura-web";
import { errorDeCodigo } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeHoja } from "../ui/patrones/HojaDeAccionConMotivo.cliente";
import { RUTA_DE_FACTURAS } from "../ui/plantillas/compras/rutas-de-compras";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/** Los adjuntos de una factura, del lado del servidor: fina (ADR-015). La empresa y quién actúa salen de la SESIÓN; el permiso, el alcance y la idempotencia los decide el servidor. */
const lectura: DependenciasDeAdjuntosWeb = {
  consultas: web.consultasDeCompras,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};
const escritura: DependenciasDeSubidaWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

export function cargarLosAdjuntos(contexto: ContextoOperativo, comprobanteId: string) {
  return adjuntosDeLaFactura(lectura, contexto, comprobanteId);
}

export async function urlDeDescargaDelAdjunto(adjuntoId: string): Promise<string | null> {
  const r = await conLaEmpresa((contexto) => descargarElAdjunto(lectura, contexto, adjuntoId));
  return r.ok ? r.dato.url : null;
}

const sinSesion = <T>(): ResultadoDeSubida<T> => ({
  ok: false,
  motivo: "NO_PERMITIDO",
  error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA"),
});

export async function pedirSubidaDeAdjuntoDesdeLaPantalla(
  comprobanteId: string,
  entrada: unknown,
): Promise<ResultadoDeSubida<SubidaParaLaPantalla>> {
  const r = await conLaEmpresa(async (contexto) => ({
    ok: true as const,
    dato: await pedirSubidaDeAdjuntoDeFactura(escritura, contexto, comprobanteId, entrada),
  }));
  return r.ok ? r.dato : sinSesion();
}

export async function confirmarSubidaDeAdjuntoDesdeLaPantalla(
  entrada: unknown,
): Promise<ResultadoDeSubida<null>> {
  const r = await conLaEmpresa(async (contexto) => ({
    ok: true as const,
    dato: await confirmarSubidaDeAdjuntoDeFactura(escritura, contexto, entrada),
  }));
  return r.ok ? r.dato : sinSesion();
}

export async function anularElAdjuntoDesdeLaPantalla(
  comprobanteId: string,
  adjuntoId: string,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  const r = await conLaEmpresa((contexto) =>
    anularElAdjuntoDeFactura(escritura, contexto, { adjuntoId, motivo: textoDe(datos, "motivo") }),
  );
  return r.ok
    ? { estado: "HECHO", ruta: `${RUTA_DE_FACTURAS}/${encodeURIComponent(comprobanteId)}` }
    : { estado: "ERROR", error: r.error };
}
