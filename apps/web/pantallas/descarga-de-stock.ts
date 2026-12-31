import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import { respuestaDeErrorDeDescarga } from "./respuesta-de-error-de-descarga";
import {
  exportarElArchivoDeExistencias,
  exportarElArchivoDeMovimientos,
} from "../servidor/stock-exportacion";

/**
 * La descarga de los archivos de stock. Mismo molde que las demás: nunca se cachea (`private, no-store`), el nombre del archivo sale del catálogo y de fechas validadas, un error sale
 * como el texto de su motivo (`respuestaDeErrorDeDescarga`) y ante cualquier fallo no sale un archivo a medias.
 */
const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function respuestaDeArchivo(
  lectura: Respuesta<Readonly<{ nombre: string; contenido: Uint8Array }>>,
): Response {
  if (!lectura.ok) return respuestaDeErrorDeDescarga(lectura.error);
  const { nombre, contenido } = lectura.dato;
  return new Response(contenido as Uint8Array<ArrayBuffer>, {
    status: 200,
    headers: {
      "Content-Type": TIPO_XLSX,
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Content-Length": String(contenido.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function descargarElArchivoDeExistencias(): Promise<Response> {
  return respuestaDeArchivo(await exportarElArchivoDeExistencias());
}

export async function descargarElArchivoDeMovimientos(
  parametros: URLSearchParams,
): Promise<Response> {
  return respuestaDeArchivo(
    await exportarElArchivoDeMovimientos({
      desde: parametros.get("desde") ?? undefined,
      hasta: parametros.get("hasta") ?? undefined,
    }),
  );
}
