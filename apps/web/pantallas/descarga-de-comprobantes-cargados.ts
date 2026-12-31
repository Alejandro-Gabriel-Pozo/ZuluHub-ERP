import { respuestaDeErrorDeDescarga } from "./respuesta-de-error-de-descarga";
import { DESDE_VENTAS_CARGADAS } from "./origenes-de-descarga";
import { exportarElArchivoDeComprobantes } from "../servidor/ventas-cargadas-exportacion";

/**
 * La descarga del archivo de comprobantes de venta cargados (ruta `/ventas-cargadas/exportar`). Mismo molde que la de compras: el pedido se pasa por `exportarElArchivoDeComprobantes` (sesión, empresa, permisos y alcance
 * los decide el servidor; del pedido solo se leen la sucursal, `desde`, `hasta` y el formato, y la entrada los valida con lista de permitidos) y recién con su resultado sale el archivo.
 *
 * - Nunca se cachea (`private, no-store`): lleva importes y datos de clientes de la empresa.
 * - El nombre del archivo sale del catálogo y de las dos fechas validadas; nada que escriba el cliente va en la cabecera.
 * - Un error sale como el TEXTO de su motivo (el del catálogo, en la página de rechazo) con el estado HTTP de su código: sin JSON, sin código técnico, sin detalle y sin lo que el cliente escribió (`respuestaDeErrorDeDescarga`).
 * - Falla cerrado: ante cualquier fallo no sale un archivo a medias.
 * Chequeo: `test/web/ventas-cargadas-exportacion-descarga.test.ts`.
 */

const SIN_CACHE = "private, no-store";
const TIPO_DE_ARCHIVO = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
} as const;

export async function descargarElArchivoDeComprobantes(
  parametros: URLSearchParams,
): Promise<Response> {
  const lectura = await exportarElArchivoDeComprobantes({
    ...(parametros.has("sucursal") ? { sucursalElegida: parametros.get("sucursal") } : {}),
    desde: parametros.get("desde") ?? undefined,
    hasta: parametros.get("hasta") ?? undefined,
    ...(parametros.has("formato") ? { formato: parametros.get("formato") } : {}),
  });
  if (!lectura.ok) return respuestaDeErrorDeDescarga(lectura.error, DESDE_VENTAS_CARGADAS);
  const { nombre, formato, contenido } = lectura.dato;
  return new Response(contenido as Uint8Array<ArrayBuffer>, {
    status: 200,
    headers: {
      "Content-Type": TIPO_DE_ARCHIVO[formato],
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Content-Length": String(contenido.byteLength),
      "Cache-Control": SIN_CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
