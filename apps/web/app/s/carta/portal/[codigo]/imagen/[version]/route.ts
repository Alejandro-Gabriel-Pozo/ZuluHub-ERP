import { puertaOpcional } from "../../../../../../..//servidor/pedido";
import { atenderLaImagenDelPortal } from "../../../../../../..//servidor/respuesta-de-imagen-del-portal";

// `/portal/<código>/imagen/<versión>.webp`: la imagen de la variante B del portal, traída del proveedor por el servidor y entregada desde la dirección del propio portal (la CSP solo deja imágenes
// propias). Solo GET (y HEAD, que Next deriva de él); cualquier otro método responde 405. Todo lo que no se sirve es un 404 neutro.
// `node:https` y `node:dns` necesitan Node: nunca en el borde. Y no se genera al compilar: depende de la base y del host.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// El traedor corta a los 8 s para estas imágenes y la lectura del portal es la de la página: 15 s alcanzan con margen, y una función colgada no queda abierta de más.
export const maxDuration = 15;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ codigo: string; version: string }> },
): Promise<Response> {
  const { codigo, version } = await params;
  // S2 y H-DOM-1: el host se resuelve OTRA VEZ acá y el portal se busca en la marca y en el dueño de ESTE host (la puerta entera).
  const puerta = await puertaOpcional("CARTA");
  return atenderLaImagenDelPortal(puerta, codigo, { tipo: "IMAGEN" }, version);
}
