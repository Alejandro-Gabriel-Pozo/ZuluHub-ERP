import { puertaOpcional } from "../../../../../../../servidor/pedido";
import { atenderLaImagenDelPortal } from "../../../../../../../servidor/respuesta-de-imagen-del-portal";

// `/portal/<código>/icono/<versión>.webp`: el ícono cuadrado de la pestaña (favicon) del portal, a partir del logo de la empresa, traído del proveedor por el servidor y entregado desde la dirección del propio portal (la CSP solo deja
// imágenes propias). Solo GET (y HEAD, que Next deriva de él); cualquier otro método responde 405. Todo lo que no se sirve es un 404 neutro.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ codigo: string; version: string }> },
): Promise<Response> {
  const { codigo, version } = await params;
  // S2 y H-DOM-1: el host se resuelve OTRA VEZ acá y el portal se busca en la marca y en el dueño de ESTE host (la puerta entera).
  const puerta = await puertaOpcional("CARTA");
  return atenderLaImagenDelPortal(puerta, codigo, { tipo: "ICONO" }, version);
}
