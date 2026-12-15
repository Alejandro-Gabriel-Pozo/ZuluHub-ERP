import "server-only";
import { headers } from "next/headers";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  crearEscritorDeCsvDePlanilla,
  crearEscritorDePlanilla,
} from "../../../src/composicion/escritor-de-planilla";
import {
  exportarLosComprobantesCargados,
  type ArchivoDeComprobantes,
  type DependenciasDeLaExportacionDeComprobantes,
} from "../../../src/composicion/ventas-cargadas-exportacion-web";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * La descarga del archivo de comprobantes de venta cargados (Excel o CSV) para la ruta `/ventas-cargadas/exportar`: resuelve QUIÉN y DÓNDE (sesión, origen propio y empresa elegida, nunca lo que diga el navegador)
 * y llama a `src/composicion/ventas-cargadas-exportacion-web.ts`, donde se prueba todo lo demás. El caso exige `ventas_cargadas.exportar` adentro. Se rechaza todo pedido que no salga de esta misma aplicación
 * (`Sec-Fetch-Site`): la descarga deja un registro de auditoría, y un sitio ajeno no puede dispararla.
 * Previene: registros de auditoría sembrados desde otro sitio. Chequeo: `test/web/ventas-cargadas-exportacion-descarga.test.ts`.
 */

const dependencias: DependenciasDeLaExportacionDeComprobantes = {
  casos: () => web.casosDeUsoDeVentaSinEmision(),
  escritorDeExcel: crearEscritorDePlanilla(),
  escritorDeCsv: crearEscritorDeCsvDePlanilla(),
  respuesta: dependenciasDeSesion.respuesta,
};

/** Desde esta misma aplicación: un clic en un enlace del sitio (`same-origin`) o la dirección tipeada o marcada (`none`). Lo demás, incluida la ausencia del dato, se rechaza. */
const ORIGENES_PERMITIDOS: ReadonlySet<string> = new Set(["same-origin", "none"]);

export async function exportarElArchivoDeComprobantes(
  parametros: unknown,
): Promise<Respuesta<ArchivoDeComprobantes>> {
  const origen = (await headers()).get("sec-fetch-site");
  if (origen === null || !ORIGENES_PERMITIDOS.has(origen)) {
    return { ok: false, error: errorDeCodigo("SIN_PERMISO") };
  }
  return conLaEmpresa((contexto) =>
    exportarLosComprobantesCargados(dependencias, contexto, parametros),
  );
}
