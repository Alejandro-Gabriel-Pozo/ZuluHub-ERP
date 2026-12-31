import { errorDeCodigo } from "../../../src/capacidades/experiencia/respuesta";
import { conLaEmpresa } from "../servidor/con-la-empresa";
import { pdfDelPresupuesto } from "../servidor/pdf-de-presupuesto";
import { respuestaDeErrorDeDescarga } from "./respuesta-de-error-de-descarga";
import { desdeElPresupuesto } from "./origenes-de-descarga";

/**
 * La descarga del PDF de un presupuesto (`.../presupuestos/[id]/pdf`). El firmado se entrega redirigiendo al enlace de 60 s del almacén (es el mismo archivo que se emitió); el borrador se
 * dibuja en el momento y no se guarda. Nunca se cachea; un error sale como el texto de su motivo, sin detalle. El nombre del archivo no lleva datos del cliente.
 * Chequeo: `test/web/pdf-de-presupuesto-descarga.test.ts`.
 */
const SIN_CACHE = "private, no-store";

export async function descargarElPdfDePresupuesto(id: string): Promise<Response> {
  const respuesta = await conLaEmpresa((contexto) => pdfDelPresupuesto(contexto, id));
  if (!respuesta.ok) return respuestaDeErrorDeDescarga(respuesta.error, desdeElPresupuesto(id));
  const pdf = respuesta.dato;
  if (pdf.tipo === "EMITIDO") {
    // Lo que no sea https (o el enlace falso de las pruebas) no se sigue.
    if (!pdf.enlace.startsWith("https://")) {
      return respuestaDeErrorDeDescarga(
        errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA"),
        desdeElPresupuesto(id),
      );
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: pdf.enlace,
        "Cache-Control": SIN_CACHE,
        "Referrer-Policy": "no-referrer",
      },
    });
  }
  return new Response(new Uint8Array(pdf.bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Presupuesto-${pdf.numero}-borrador.pdf"`,
      "Content-Length": String(pdf.bytes.length),
      "Cache-Control": SIN_CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
