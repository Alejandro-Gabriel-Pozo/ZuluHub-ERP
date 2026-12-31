import { respuestaDeErrorDeDescarga } from "./respuesta-de-error-de-descarga";
import { conElPeriodo, DESDE_EL_LIBRO_IVA } from "./origenes-de-descarga";
import { exportarElArchivoDelLibroIva } from "../servidor/libro-iva";

/**
 * La descarga del archivo del Libro IVA Compras (ruta `/compras/libro-iva/exportar`). Mismo molde que la del PDF: el pedido se pasa por `exportarElArchivoDelLibroIva` (sesión, empresa, permisos y alcance los
 * decide el servidor; del pedido solo se leen `desde` y `hasta`, ya validados como fechas civiles dentro de 12 meses) y recién con su resultado sale el archivo.
 *
 * - Nunca se cachea (`private, no-store`): lleva importes de la empresa.
 * - El nombre del archivo sale del catálogo y de las dos fechas validadas; nada que escriba el cliente va en la cabecera.
 * - Un error sale como el TEXTO de su motivo (el del catálogo, en la página de rechazo) con el estado HTTP de su código: sin JSON, sin código técnico, sin detalle y sin lo que el cliente escribió (`respuestaDeErrorDeDescarga`).
 * - Falla cerrado: ante cualquier fallo no sale un archivo a medias.
 * Chequeo: `test/web/libro-iva-descarga.test.ts`.
 */

const SIN_CACHE = "private, no-store";
const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function descargarElArchivoDelLibroIva(
  parametros: URLSearchParams,
): Promise<Response> {
  const lectura = await exportarElArchivoDelLibroIva({
    desde: parametros.get("desde") ?? undefined,
    hasta: parametros.get("hasta") ?? undefined,
  });
  if (!lectura.ok)
    return respuestaDeErrorDeDescarga(lectura.error, conElPeriodo(DESDE_EL_LIBRO_IVA, parametros));
  const { nombre, contenido } = lectura.dato;
  return new Response(contenido as Uint8Array<ArrayBuffer>, {
    status: 200,
    headers: {
      "Content-Type": TIPO_XLSX,
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Content-Length": String(contenido.byteLength),
      "Cache-Control": SIN_CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
