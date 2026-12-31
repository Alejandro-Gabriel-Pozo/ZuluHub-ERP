import { conLaEmpresa } from "../servidor/con-la-empresa";
import { pdfDelPedido } from "../servidor/pedido-descargable";
import { diciendoElPermiso } from "../servidor/permisos-de-la-persona";
import { respuestaDeErrorDeDescarga } from "./respuesta-de-error-de-descarga";
import { desdeElPedidoDePago } from "./origenes-de-descarga";

/** La descarga del PDF de un pedido de pago (`.../pedidos-de-pago/[id]/pdf`). Nunca se cachea; un error sale como el texto de su motivo, sin detalle. El nombre del archivo es el número del pedido. */
export async function descargarElPdfDelPedido(id: string): Promise<Response> {
  const respuesta = await conLaEmpresa(async (contexto) =>
    diciendoElPermiso(contexto, await pdfDelPedido(contexto, id), "pedidos_de_pago.enviar"),
  );
  if (!respuesta.ok) return respuestaDeErrorDeDescarga(respuesta.error, desdeElPedidoDePago(id));
  const { nombre, bytes } = respuesta.dato;
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
