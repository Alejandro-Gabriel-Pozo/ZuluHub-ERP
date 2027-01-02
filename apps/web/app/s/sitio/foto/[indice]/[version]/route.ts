import { puertaOpcional } from "../../../../../../servidor/pedido";
import { atenderLaFotoDelSitio } from "../../../../../../servidor/sitio-publico";

// `/foto/<lugar>/<versión>.webp`: la foto de una tarjeta del sitio, entregada desde su propio host (la CSP solo deja imágenes propias). Todo lo que no se sirve es un 404 neutro.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ indice: string; version: string }> },
): Promise<Response> {
  const { indice, version } = await params;
  return atenderLaFotoDelSitio(await puertaOpcional("SITIO"), indice, version);
}
