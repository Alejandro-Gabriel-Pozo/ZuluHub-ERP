import { respuestaDeErrorDeDescarga } from "./respuesta-de-error-de-descarga";
import { desdeElComprobante } from "./origenes-de-descarga";
import { errorDeCodigo } from "../../../src/capacidades/experiencia/respuesta";
import { generarElPdfDeLaFactura } from "../servidor/pdf-de-la-factura";
import { verElModeloDeImpresion } from "../servidor/facturacion";
import { FORMA_DE_ID } from "./comprobante-por-id";
import { entradaDelPdf, nombreDelArchivoPdf } from "./pdf-de-la-factura";

/**
 * La descarga del PDF de un comprobante (ruta `.../comprobantes/[id]/pdf`). Mismo camino que la vista de impresión: valida la forma del
 * id ANTES de preguntar, pide el modelo con `verElModeloDeImpresion` (sesión, empresa, `comprobantes.ver` y sucursal los decide el
 * servidor; el que no corresponde se dice igual que el que no existe) y recién con ese modelo genera el PDF.
 *
 * - Nunca se cachea (`private, no-store`): es un comprobante con datos de un cliente.
 * - El nombre del archivo sale de listas cerradas del modelo (ver `nombreDelArchivoPdf`); nada del cliente va en la cabecera ni en la URL.
 * - Un error sale como el TEXTO de su motivo (el del catálogo, en la página de rechazo) con el estado HTTP de su código: sin JSON, sin código técnico, sin detalle y sin lo que el cliente escribió (`respuestaDeErrorDeDescarga`).
 * - Descargar dos veces el mismo comprobante da el mismo PDF byte a byte: la fecha de creación de los metadatos es la de EMISIÓN (`entradaDelPdf`),
 *   no la hora de la descarga.
 * - Falla cerrado: ante cualquier fallo no sale un PDF a medias.
 * Chequeo: `test/web/pdf-descarga.test.ts`.
 */

const SIN_CACHE = "private, no-store";

export async function descargarElPdf(id: string): Promise<Response> {
  if (!FORMA_DE_ID.test(id)) {
    return respuestaDeErrorDeDescarga(
      errorDeCodigo("FISCAL_COMPROBANTE_NO_ENCONTRADO"),
      desdeElComprobante(id),
    );
  }
  // El PDF pide SOLO su formato de logo (JPEG): el WebP de la pantalla no se trae.
  const lectura = await verElModeloDeImpresion({ comprobanteId: id }, "PDF");
  if (!lectura.ok) return respuestaDeErrorDeDescarga(lectura.error, desdeElComprobante(id));
  const modelo = lectura.dato.modelo;
  const pdf = await generarElPdfDeLaFactura(entradaDelPdf(modelo, lectura.dato.logo));
  if (!pdf.ok) return respuestaDeErrorDeDescarga(pdf.error, desdeElComprobante(id));
  return new Response(pdf.dato, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nombreDelArchivoPdf(modelo)}"`,
      "Content-Length": String(pdf.dato.length),
      "Cache-Control": SIN_CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
