import {
  respuestaDeFalloDelLogo,
  respuestaDelLogo,
} from "../../../../../../../../../../src/composicion/respuesta-de-logo";
import { cargarLaImagenDelPortal } from "../../../../../../../../servidor/portal";

// `/catalogo/portal/imagen/<versión>.webp`: la imagen GUARDADA del portal para la vista previa de la pantalla «Portal». La CSP de la app solo deja imágenes propias, así que el servidor trae la imagen
// del proveedor con el traedor seguro (el del portal público) y la entrega desde acá. Con sesión y empresa: el servidor decide quién y qué ve (`vidrieras.ver`); la versión tiene que ser la guardada. Solo GET.
// Todo lo que no se sirve es un 404 neutro. `node:https` y `node:dns` necesitan Node, y depende de la base y de la sesión: nunca se genera al compilar. 15 s alcanzan (el traedor corta a los 8).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ version: string }> },
): Promise<Response> {
  try {
    const { version } = await params;
    return respuestaDelLogo(await cargarLaImagenDelPortal(version), true);
  } catch {
    // Sin detalle: puede traer datos de conexión.
    console.error("[portal] no se pudo atender la imagen de la vista previa");
    return respuestaDeFalloDelLogo();
  }
}
