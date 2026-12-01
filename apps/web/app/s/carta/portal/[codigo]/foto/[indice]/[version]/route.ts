import { puertaOpcional } from "../../../../../../../..//servidor/pedido";
import { atenderLaFotoDelPortal } from "../../../../../../../..//servidor/respuesta-de-imagen-del-portal";

// `/portal/<código>/foto/<lugar>/<versión>.webp`: la foto de la tarjeta que ocupa ese lugar del listado, servida como la imagen del portal. Un lugar que no es un entero chico es un 404 neutro.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ codigo: string; indice: string; version: string }> },
): Promise<Response> {
  const { codigo, indice, version } = await params;
  const puerta = await puertaOpcional("CARTA");
  return atenderLaFotoDelPortal(puerta, codigo, indice, version);
}
