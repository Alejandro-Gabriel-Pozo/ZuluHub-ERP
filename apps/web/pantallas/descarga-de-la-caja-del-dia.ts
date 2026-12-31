import { respuestaDeErrorDeDescarga } from "./respuesta-de-error-de-descarga";
import { DESDE_EL_CIERRE_DEL_DIA } from "./origenes-de-descarga";
import { exportarElArchivoDeLaCaja } from "../servidor/caja-del-dia-exportacion";

/**
 * La descarga del archivo de la caja del día. Mismo molde que las demás: nunca se cachea (`private, no-store`), el nombre del archivo sale del catálogo y de la fecha validada, un error sale
 * como el texto de su motivo y ante cualquier fallo no sale un archivo a medias.
 */
const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function descargarElArchivoDeLaCaja(parametros: URLSearchParams): Promise<Response> {
  const lectura = await exportarElArchivoDeLaCaja(parametros.get("fecha") ?? undefined);
  if (!lectura.ok) return respuestaDeErrorDeDescarga(lectura.error, DESDE_EL_CIERRE_DEL_DIA);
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
