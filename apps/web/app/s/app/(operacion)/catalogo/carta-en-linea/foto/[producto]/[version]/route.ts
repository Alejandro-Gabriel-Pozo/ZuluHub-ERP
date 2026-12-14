import { atenderLaFotoDelPlato } from "../../../../../../../../../servidor/platos-de-la-carta";

// `/catalogo/carta-en-linea/foto/<producto>/<versión>.webp`: la foto GUARDADA de un plato, para la miniatura y la hoja de «Carta en línea» (DEC-CAT-048). La CSP de la app solo deja imágenes propias,
// así que el servidor trae la imagen del proveedor con el traedor seguro (el de la carta pública) y la entrega desde acá. Con sesión y empresa: el servidor decide quién y qué ve (`productos.ver`); la
// versión tiene que ser la guardada. Solo GET. Todo lo que no se sirve es un 404 neutro. `node:https` y `node:dns` necesitan Node, y depende de la base y de la sesión: nunca se genera al compilar.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ producto: string; version: string }> },
): Promise<Response> {
  const { producto, version } = await params;
  return atenderLaFotoDelPlato(producto, version);
}
